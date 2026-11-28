import { Router, type IRouter } from "express";
import { z } from "zod";
import { and, eq, gt } from "drizzle-orm";
import { manifestApps, manifestConfirmations } from "@workspace/db";
import { CreateCalendarEventBody, CreateCalendarEventResponse, GetAppCalendarResponse,
  GetCalendarConnectionResponse, ConnectCalendarResponse, DisconnectCalendarResponse, CalendarCallbackQueryParams } from "@workspace/api-zod";
import { randomBytes } from "node:crypto";
import { identity, routeId } from "../lib/manifest-identity";
import { HttpError } from "../lib/manifest-service";
import { opaque } from "../lib/calendar-policy";
import { calendarOwnerLock, personalCalendar, type CalendarTx } from "../lib/calendar-service";

const dateTime = z.string().datetime({ offset: true });
const eventInput = z.object({ summary: z.string().trim().min(1).max(150), start: dateTime, end: dateTime })
  .refine(e => Date.parse(e.end) > Date.parse(e.start), "End must be after start");
function eventView(e: any) {
  return { id: e.id, summary: e.summary ?? "(Untitled)", start: e.start?.dateTime ?? e.start?.date ?? "", end: e.end?.dateTime ?? e.end?.date ?? "",
    ...(typeof e.htmlLink === "string" && e.htmlLink.startsWith("https://") ? { htmlLink: e.htmlLink } : {}) };
}
export function createCalendarRouter(service = personalCalendar): IRouter {
  const router: IRouter = Router();
  const cookie = "__Secure-manifest-calendar";
  router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); res.setHeader("Referrer-Policy", "no-referrer"); next(); });
  router.get("/calendar/connection", async (req, res) => {
    res.json(GetCalendarConnectionResponse.parse(await service.status(identity(req))));
  });
  router.post("/calendar/connect", async (req, res) => {
    const browser = opaque();
    const authorizationUrl = await service.begin(identity(req), browser);
    res.cookie(cookie, browser, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/manifest/calendar", maxAge: 600000 });
    res.json(ConnectCalendarResponse.parse({ authorizationUrl }));
  });
  router.get("/calendar/callback", async (req, res) => {
    const input = CalendarCallbackQueryParams.parse(req.query);
    const raw = req.headers.cookie?.split(";").map(s => s.trim()).find(s => s.startsWith(`${cookie}=`))?.slice(cookie.length + 1) ?? "";
    const result = await service.callback(identity(req), raw, input.state, input.code, input.error);
    res.clearCookie(cookie, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/manifest/calendar" });
    if (result === "connected") {
      res.redirect(303, "/settings?calendar=connected");
      return;
    }
    if (result === "denied") {
      res.redirect(303, "/settings?calendar=denied");
      return;
    }
    res.redirect(303, "/settings?calendar=error");
  });
  router.delete("/calendar/connection", async (req, res) => {
    res.json(DisconnectCalendarResponse.parse(await service.disconnect(identity(req))));
  });
  async function permitted(tx: CalendarTx, owner: string, id: string, permission: string) {
    // Lock the definition/grants through the external request; concurrent revocation cannot race the write.
    const [app] = await tx.select().from(manifestApps).where(and(eq(manifestApps.id, id), eq(manifestApps.ownerId, owner))).for("update");
    if (!app) throw new HttpError(404, "App not found");
    if (!app.spec.permissions.includes(permission) || !app.permissions.includes(permission))
      throw new HttpError(403, `This app requires an explicit ${permission} grant in its permissions.`);
    return app;
  }
  router.get("/apps/:id/calendar", async (req, res) => {
    const owner = identity(req);
    const output = await calendarOwnerLock(owner, async tx => {
      await permitted(tx, owner, routeId(req), "calendar.read");
      const current = await service.connection(tx, owner);
      const params = new URLSearchParams({ timeMin: new Date().toISOString(), timeMax: new Date(Date.now() + 7 * 86400000).toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "50" });
      const page = z.string().max(2000).optional().parse(req.query.pageToken);
      if (page) params.set("pageToken", page);
      const response = await service.request(tx, owner, current, `/calendar/v3/calendars/primary/events?${params}`);
      const data = await response.json() as any;
      return GetAppCalendarResponse.parse({ source: "Google Calendar · live · next 7 days", events: (data.items ?? []).map(eventView), ...(data.nextPageToken ? { nextPageToken: data.nextPageToken } : {}) });
    });
    res.json(output);
  });
  router.post("/apps/:id/calendar", async (req, res) => {
    const owner = identity(req), input = CreateCalendarEventBody.parse(req.body);
    const result = await calendarOwnerLock(owner, async tx => {
      const app = await permitted(tx, owner, routeId(req), "calendar.write");
      const current = await service.connection(tx, owner);
      if (!input.confirmationToken) {
        const event = eventInput.parse(input), token = randomBytes(24).toString("hex");
        await tx.insert(manifestConfirmations).values({
          token, appId: app.id, ownerId: owner, connectionId: current.generation, appVersion: app.version,
          payload: { ...event, eventId: randomBytes(16).toString("hex") }, expiresAt: new Date(Date.now() + 300000),
        });
        return { status: "confirmation_required", message: `Create "${event.summary}" from ${event.start} to ${event.end} on ${current.account}'s primary Google Calendar? No invitations will be sent. This confirmation expires in 5 minutes.`, confirmationToken: token };
      }
      // No caller-supplied event fields are used during confirmation.
      const [pending] = await tx.update(manifestConfirmations).set({ consumed: true }).where(and(
        eq(manifestConfirmations.token, input.confirmationToken), eq(manifestConfirmations.appId, app.id),
        eq(manifestConfirmations.ownerId, owner), eq(manifestConfirmations.connectionId, current.generation),
        eq(manifestConfirmations.appVersion, app.version), eq(manifestConfirmations.consumed, false),
        gt(manifestConfirmations.expiresAt, new Date()),
      )).returning();
      if (!pending) throw new HttpError(409, "Confirmation expired, connection/app changed, or already used. Review the event again.");
      const { summary, start, end, eventId } = pending.payload;
      const response = await service.request(tx, owner, current, "/calendar/v3/calendars/primary/events?sendUpdates=none", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: eventId, summary, start: { dateTime: start }, end: { dateTime: end } }),
      });
      // Consume even if Google returns malformed JSON or an ambiguous transport result.
      const data = await response.json().catch(() => null);
      const parsed = CreateCalendarEventResponse.safeParse({ status: "created", message: "Event created in Google Calendar.", event: data && eventView(data) });
      if (!parsed.success) throw new HttpError(502, "Google returned an unrecognized write result. Check Calendar before trying again; confirmation was consumed.");
      return parsed.data;
    });
    res.json(CreateCalendarEventResponse.parse(result));
  });
  return router;
}
export default createCalendarRouter();
