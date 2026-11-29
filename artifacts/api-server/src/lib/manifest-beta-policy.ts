import { and, count, eq, gt, lt, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db, manifestOperationLeases, manifestUsageWindows } from "@workspace/db";
import { HttpError } from "./manifest-service";
import { betaPolicy } from "./manifest-beta-rules";
import { betaStorageMessage, reportBetaStorageFailure } from "./manifest-beta-storage";

// Independent API instances use their own clients but the same database locks,
// lease rows and usage rows. Injectable client also permits isolated DB tests.
export function createBetaControls(database: typeof db = db) {

async function consumeBetaCredits(ownerId: string, credits: number, env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV !== "production") return;
  const policy = betaPolicy(env);
  if (!policy.enabled || policy.dailyCredits === null || policy.globalDailyCredits === null) {
    throw new HttpError(503, "Controlled-beta usage is disabled until per-user and global daily credit limits and the billing switch are configured.");
  }
  if (!Number.isInteger(credits) || credits < 1 || credits > policy.dailyCredits) {
    throw new HttpError(400, "Invalid usage reservation.");
  }
  const window = new Date().toISOString().slice(0, 10);
  try {
    await database.transaction(async tx => {
      const reserve = (id: string, limit: number) => tx.insert(manifestUsageWindows)
        .values({ ownerId:id, window, creditsUsed:credits })
        .onConflictDoUpdate({
          target: [manifestUsageWindows.ownerId, manifestUsageWindows.window],
          set: { creditsUsed: sql`${manifestUsageWindows.creditsUsed} + ${credits}` },
          setWhere: sql`${manifestUsageWindows.creditsUsed} + ${credits} <= ${limit}`,
        })
        .returning({ creditsUsed: manifestUsageWindows.creditsUsed });
      const [userReservation] = await reserve(ownerId,policy.dailyCredits!);
      if (!userReservation) throw new HttpError(429, "The account's daily beta credit limit has been reached.");
      const [globalReservation] = await reserve("__manifest_global_beta__",policy.globalDailyCredits!);
      if (!globalReservation) throw new HttpError(429, "The controlled beta's global daily credit limit has been reached.");
    });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, betaStorageMessage(reportBetaStorageFailure("reserve_credits", error).reason));
  }
}

async function acquireBetaOperationLease(ownerId: string, env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV !== "production") return null;
  const policy = betaPolicy(env);
  if (!policy.enabled) throw new HttpError(503, "Controlled-beta usage is disabled until its limits are configured.");
  const id = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);
  try {
    await database.transaction(async tx => {
      // Serialize only the brief lease acquisition so per-user and global
      // concurrency checks are atomic across API instances.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(782614091)`);
      await tx.delete(manifestOperationLeases).where(lt(manifestOperationLeases.expiresAt, now));
      const [global] = await tx.select({ total: count() }).from(manifestOperationLeases).where(gt(manifestOperationLeases.expiresAt, now));
      if ((global?.total ?? 0) >= 12) throw new HttpError(429, "The controlled beta is at its concurrent operation limit.");
      const [owner] = await tx.select({ total: count() }).from(manifestOperationLeases)
        .where(and(eq(manifestOperationLeases.ownerId,ownerId),gt(manifestOperationLeases.expiresAt,now)));
      if ((owner?.total ?? 0) >= 2) throw new HttpError(429, "Two operations are already running. Wait before retrying.");
      await tx.insert(manifestOperationLeases).values({id,ownerId,expiresAt});
    });
    return id;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, betaStorageMessage(reportBetaStorageFailure("acquire_lease", error).reason));
  }
}

async function releaseBetaOperationLease(id: string, env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV !== "production") return;
  try {
    await database.delete(manifestOperationLeases).where(eq(manifestOperationLeases.id,id));
  } catch (error) {
    reportBetaStorageFailure("release_lease", error);
    // The lease expires automatically; do not mask the completed response.
  }
}
return { consumeBetaCredits, acquireBetaOperationLease, releaseBetaOperationLease };
}

export const { consumeBetaCredits, acquireBetaOperationLease, releaseBetaOperationLease } = createBetaControls();
