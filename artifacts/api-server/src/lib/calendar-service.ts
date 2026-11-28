import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db, calendarConnections, calendarOAuthStates, manifestConfirmations } from "@workspace/db";
import { calendarConfig, calendarScope, calendarSetupMessage, digest, opaque, seal, unseal, type CalendarConfig } from "./calendar-policy";
import { CalendarAuthorizationError, googleCalendarProvider, type CalendarProvider } from "./calendar-provider";
import { HttpError } from "./manifest-service";

export type CalendarTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type CalendarConnectionRow = typeof calendarConnections.$inferSelect;
type Credentials = { access: string; refresh: string };
// Cross-process owner lock: serializes callbacks, refreshes, disconnect, grants, and writes.
// Expected errors commit security state (consumed state/confirmation, revoked credentials).
export async function calendarOwnerLock<T>(owner: string, action: (tx: CalendarTx) => Promise<T>): Promise<T> {
  const result = await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(78123, hashtext(${owner}))`);
    try { return { value: await action(tx) }; }
    catch (error) {
      if (error instanceof HttpError) return { error };
      throw error;
    }
  });
  if ("error" in result) throw result.error;
  return result.value;
}
export function createCalendarService(provider: CalendarProvider = googleCalendarProvider, config = calendarConfig, now = Date.now) {
  function configured() {
    const value = config();
    if (!value) throw new HttpError(503, calendarSetupMessage);
    return value;
  }
  async function row(tx: CalendarTx, owner: string) {
    await tx.insert(calendarConnections).values({ ownerId: owner, generation: opaque() }).onConflictDoNothing();
    return (await tx.select().from(calendarConnections).where(eq(calendarConnections.ownerId, owner)))[0]!;
  }
  async function invalidate(tx: CalendarTx, owner: string) {
    await tx.update(calendarConnections).set({ generation: opaque(), subject: null, account: null, credentials: null, expiresAt: null }).where(eq(calendarConnections.ownerId, owner));
    await tx.delete(calendarOAuthStates).where(eq(calendarOAuthStates.ownerId, owner));
    await tx.update(manifestConfirmations).set({ consumed: true }).where(eq(manifestConfirmations.ownerId, owner));
  }
  async function connection(tx: CalendarTx, owner: string) {
    configured();
    const current = await row(tx, owner);
    if (!current.credentials || !current.account || !current.subject) throw new HttpError(409, "Connect your own Google Calendar in Settings first.");
    return current;
  }
  async function access(tx: CalendarTx, owner: string, current: CalendarConnectionRow) {
    const cfg = configured(), credentials = unseal<Credentials>(current.credentials!, owner, cfg.key);
    if (current.expiresAt && current.expiresAt.getTime() > now() + 60000) return credentials.access;
    try {
      const next = await provider.refresh(cfg, credentials.refresh);
      if (next.scope && !next.scope.split(" ").includes(calendarScope)) throw new CalendarAuthorizationError();
      const updated = { access: next.access_token, refresh: next.refresh_token ?? credentials.refresh };
      await tx.update(calendarConnections).set({ credentials: seal(updated, owner, cfg.key), expiresAt: new Date(now() + next.expires_in * 1000) }).where(eq(calendarConnections.ownerId, owner));
      return updated.access;
    } catch (error) {
      if (error instanceof CalendarAuthorizationError) await invalidate(tx, owner);
      throw error;
    }
  }
  return {
    configured,
    connection,
    async status(owner: string) {
      return calendarOwnerLock(owner, async tx => {
        const current = await row(tx, owner), ready = !!config();
        return { configured: ready, connected: ready && !!current.credentials,
          ...(current.credentials && current.account ? { account: current.account, connectionId: current.generation } : {}),
          message: !ready ? calendarSetupMessage : current.credentials ? "Connected to your personal Google Calendar. Each tool still needs your explicit permission." : "Connect your own Google account. The builder's workspace connector is never used." };
      });
    },
    async begin(owner: string, browser: string) {
      const cfg = configured();
      return calendarOwnerLock(owner, async tx => {
        const current = await row(tx, owner), state = opaque(), verifier = opaque();
        await tx.delete(calendarOAuthStates).where(lt(calendarOAuthStates.expiresAt, new Date(now())));
        await tx.delete(calendarOAuthStates).where(eq(calendarOAuthStates.ownerId, owner));
        await tx.insert(calendarOAuthStates).values({ hash: digest(state), ownerId: owner, generation: current.generation,
          browserHash: digest(browser), verifier: seal(verifier, owner, cfg.key), expiresAt: new Date(now() + 600000) });
        return provider.authorization(cfg, state, digest(verifier));
      });
    },
    async callback(owner: string, browser: string, state: string, code?: string, denied?: string) {
      const cfg = configured();
      return calendarOwnerLock(owner, async tx => {
        const [pending] = await tx.delete(calendarOAuthStates).where(and(
          eq(calendarOAuthStates.hash, digest(state)), eq(calendarOAuthStates.ownerId, owner),
          eq(calendarOAuthStates.browserHash, digest(browser)), gt(calendarOAuthStates.expiresAt, new Date(now())),
        )).returning();
        if (!pending) throw new HttpError(409, "Calendar authorization expired, was already used, or belongs to another browser or user.");
        const current = await row(tx, owner);
        if (pending.generation !== current.generation) throw new HttpError(409, "Calendar connection changed. Start again.");
        if (denied) return "denied";
        if (!code) throw new HttpError(400, "Google did not provide an authorization code. Start again.");
        const tokens = await provider.exchange(cfg, code, unseal<string>(pending.verifier, owner, cfg.key));
        try {
          if (!tokens.refresh_token || !tokens.scope?.split(" ").includes(calendarScope)) throw new HttpError(403, "Google did not grant offline Calendar access. Reconnect and allow the requested permissions.");
          const account = await provider.account(tokens.access_token);
          // Reconnection always rotates the generation, even for the same Google account.
          await invalidate(tx, owner);
          await tx.update(calendarConnections).set({
            generation: opaque(), subject: account.subject, account: account.account,
            credentials: seal({ access: tokens.access_token, refresh: tokens.refresh_token }, owner, cfg.key),
            expiresAt: new Date(now() + tokens.expires_in * 1000),
          }).where(eq(calendarConnections.ownerId, owner));
          return "connected";
        } catch (error) {
          await provider.revoke(tokens.refresh_token ?? tokens.access_token);
          throw error;
        }
      });
    },
    async disconnect(owner: string) {
      return calendarOwnerLock(owner, async tx => {
        const current = await row(tx, owner);
        let token: string | undefined;
        const cfg = config();
        if (cfg && current.credentials) {
          try { token = unseal<Credentials>(current.credentials, owner, cfg.key).refresh; } catch { /* Still remove inaccessible credentials. */ }
        }
        await invalidate(tx, owner);
        const revoked = token ? await provider.revoke(token) : !current.credentials;
        return { revoked, message: revoked ? "Calendar disconnected. Pending confirmations were invalidated." : "Calendar disconnected locally and pending confirmations invalidated. Google revocation could not be confirmed; remove Manifest access in your Google Account permissions too." };
      });
    },
    async request(tx: CalendarTx, owner: string, current: CalendarConnectionRow, path: string, init?: RequestInit) {
      const token = await access(tx, owner, current);
      const response = await provider.request(token, path, init);
      if (response.status === 401) {
        await invalidate(tx, owner);
        throw new CalendarAuthorizationError();
      }
      if (!response.ok) throw new HttpError(502, init?.method === "POST"
        ? "Google did not confirm the write. Check Calendar before preparing another event; this confirmation was consumed. No automatic retry was performed."
        : "Google Calendar rejected the read. Check account permissions or try again later.");
      return response;
    },
  };
}
export const personalCalendar = createCalendarService();
