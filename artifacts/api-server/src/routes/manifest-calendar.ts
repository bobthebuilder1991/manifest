import { Router, type IRouter } from "express";
import { z } from "zod";
import { CreateCalendarEventBody, CreateCalendarEventResponse, GetAppCalendarResponse,
  GetCalendarConnectionResponse, ConnectCalendarResponse, DisconnectCalendarResponse, CalendarCallbackQueryParams } from "@workspace/api-zod";
import { identity, routeId } from "../lib/manifest-identity";
import { opaque } from "../lib/calendar-policy";
import { calendarOwnerLock, personalCalendar } from "../lib/calendar-service";
import {createCalendarTools} from "../lib/calendar-tools";

export function createCalendarRouter(service = personalCalendar): IRouter {
  const router: IRouter = Router();
  const tools=createCalendarTools(service);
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
  router.get("/apps/:id/calendar", async (req, res) => {
    const owner = identity(req);
    const output = await calendarOwnerLock(owner, async tx => {
      const page = z.string().max(2000).optional().parse(req.query.pageToken);
      return tools.read(tx,owner,routeId(req),{timeMin:new Date().toISOString(),
        timeMax:new Date(Date.now()+7*86400000).toISOString(),pageToken:page});
    });
    res.json(output);
  });
  router.post("/apps/:id/calendar", async (req, res) => {
    const owner = identity(req), input = CreateCalendarEventBody.parse(req.body);
    const result = await calendarOwnerLock(owner, async tx => {
      return input.confirmationToken
        ?tools.confirm(tx,owner,routeId(req),input.confirmationToken)
        :tools.prepare(tx,owner,routeId(req),input);
    });
    res.json(CreateCalendarEventResponse.parse(result));
  });
  return router;
}
export default createCalendarRouter();
