import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import express, { type Request, type Response, type NextFunction } from "express";
import type { AddressInfo } from "node:net";
import { and, eq, inArray } from "drizzle-orm";
import { db, pool, calendarConnections, calendarOAuthStates, manifestApps, manifestConfirmations } from "@workspace/db";
import { calendarConfig, calendarScope, digest, seal, unseal, type CalendarConfig } from "./calendar-policy";
import { CalendarAuthorizationError, googleCalendarProvider, type CalendarProvider } from "./calendar-provider";
import { createCalendarService } from "./calendar-service";
import { createCalendarRouter } from "../routes/manifest-calendar";
import { manifestRouter } from "../routes/manifest";
import { createOwnedApp, HttpError, buildEditContext } from "./manifest-service";
import { AppSpecSchema } from "@workspace/manifest-runtime";
import {createCalendarTools} from "./calendar-tools";
import {generateRuntimePlan,planOwnedRuntime,executeOwnedRuntime} from "./runtime-command-service";
import {createRuntimeCommandRouter} from "../routes/manifest-runtime-command";

const event = { summary: "Mock only event", start: "2026-12-01T15:00:00Z", end: "2026-12-01T16:00:00Z" };
const fixture = AppSpecSchema.parse({ schemaVersion: 1, name: "Calendar fixture", description: "Mock Calendar tests", category: "Utilities",
  permissions: ["calendar.read", "calendar.write"], screens: [{ id: "home", title: "Home", blocks: [{ id: "note", type: "text", label: "Note", text: "Mock only" }] }] });

async function harness() {
  const users = [`calendar_a_${randomUUID()}`, `calendar_b_${randomUUID()}`];
  const cfg: CalendarConfig = { clientId: "mock-client", clientSecret: "mock-secret", redirectUri: "https://example.test/api/manifest/calendar/callback", key: randomBytes(32) };
  let clock = Date.now(), configured = true, mode = "ok", exchanges = 0, refreshes = 0, requests = 0, revocations = 0;
  const writes: any[] = [], access: string[] = [];
  const provider: CalendarProvider = {
    authorization: (_config, state, challenge) => `https://provider.test/auth?${new URLSearchParams({ state, code_challenge: challenge, code_challenge_method: "S256" })}`,
    async exchange(_config, code, verifier) {
      exchanges++;
      assert.ok(verifier.length >= 43);
      if (mode === "exchange_error") throw new HttpError(502, "Mock provider unavailable");
      return { access_token: `access-${code}`, refresh_token: `refresh-${code}`, expires_in: 3600, token_type: "Bearer", scope: mode === "scope_denied" ? "email" : calendarScope };
    },
    async account(token) { return { subject: token, account: `${token}@example.test` }; },
    async refresh(_config, token) {
      refreshes++;
      if (mode === "refresh_revoked") throw new CalendarAuthorizationError();
      if (mode === "refresh_error") throw new HttpError(502, "Temporary provider failure");
      return { access_token: `renewed-${token}`, expires_in: 3600, token_type: "Bearer" };
    },
    async revoke() { revocations++; return mode !== "revoke_error"; },
    async request(token, _path, init) {
      requests++; access.push(token);
      if (mode === "unauthorized") return new Response("{}", { status: 401 });
      if (mode === "forbidden") return new Response("{}", { status: 403 });
      if (mode === "provider_error") return new Response("{}", { status: 503 });
      if (mode === "transport_error") throw new HttpError(502, "Mock unavailable; no write retry");
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)); writes.push(body);
        if (mode === "malformed_write") return new Response("not JSON");
        return Response.json(body);
      }
      return Response.json({ items: [{ id: token, summary: `Only ${token}`, start: { date: "2026-12-01" }, end: { date: "2026-12-02" } }] });
    },
  };
  const service = createCalendarService(provider, () => configured ? cfg : null, () => clock);
  const tools=createCalendarTools(service);
  let runtimeSteps:unknown[]=[],modelRequest:Array<{role:string;content:string}>=[];
  const generator:typeof generateRuntimePlan=async(command,spec,records,screenId,mode,messages,_inspect,_complete,context)=>
    generateRuntimePlan(command,spec,records,screenId,mode,messages,undefined,async requests=>{
      modelRequest=requests;return JSON.stringify({status:"ready",message:"Review these proposed Calendar operations.",steps:runtimeSteps});
    },context);
  const serverApp = express(); serverApp.use(express.json());
  serverApp.use((req, _res, next) => {
    const userId = req.get("x-test-user") || null;
    const auth = Object.assign(() => ({ userId, tokenType: "session_token" }), { [Symbol.for("@clerk/express.auth")]: true });
    Object.defineProperty(req, "auth", { value: auth, configurable: true }); next();
  });
  // Same auth/CSRF middleware as production comes before the mounted Calendar router.
  serverApp.use((req, res, next) => {
    if (!req.get("x-test-user")) { res.status(401).json({ error: "Sign in" }); return; }
    if (req.get("sec-fetch-site") === "cross-site" && req.method !== "GET") { res.status(403).json({ error: "Cross-site write" }); return; }
    next();
  });
  serverApp.use(createCalendarRouter(service));
  serverApp.use("/commands",createRuntimeCommandRouter({
    plan:(owner,id,command,screenId,messages,_generator,timeZone)=>planOwnedRuntime(owner,id,command,screenId,messages,generator,timeZone,tools),
    execute:(owner,id,token,confirmed,cancelled)=>executeOwnedRuntime(owner,id,token,confirmed,cancelled,tools),
  }));
  serverApp.use("/main", manifestRouter);
  serverApp.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(error instanceof HttpError ? error.status : 400).json({ error: error instanceof HttpError ? error.message : "Invalid input" });
  });
  const server = serverApp.listen(0);
  async function http(owner: string, path: string, method = "GET", body?: unknown, cookie?: string, extra?: Record<string, string>) {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method, redirect: "manual",
      headers: { "x-test-user": owner, "Content-Type": "application/json", ...(cookie ? { cookie } : {}), ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const text = await response.text();
    return { status: response.status, data: text.startsWith("{") ? JSON.parse(text) : {}, headers: response.headers };
  }
  async function begin(owner: string) {
    const result = await http(owner, "/calendar/connect", "POST");
    assert.equal(result.status, 200);
    const url = new URL(result.data.authorizationUrl);
    const cookie = result.headers.get("set-cookie")!.split(";")[0]!;
    assert.match(result.headers.get("set-cookie")!, /HttpOnly/); assert.match(result.headers.get("set-cookie")!, /Secure/); assert.match(result.headers.get("set-cookie")!, /SameSite=Lax/);
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    return { state: url.searchParams.get("state")!, challenge: url.searchParams.get("code_challenge")!, cookie };
  }
  async function connect(owner: string, code: string) {
    const pending = await begin(owner);
    const result = await http(owner, `/calendar/callback?state=${pending.state}&code=${code}`, "GET", undefined, pending.cookie);
    assert.equal(result.status, 303); return pending;
  }
  const apps = await Promise.all(users.map(owner => createOwnedApp(fixture, owner, "Mock authorization fixture")));
  const path = (index = 0) => `/apps/${apps[index]!.id}/calendar`;
  async function grant(index = 0) { await db.update(manifestApps).set({ permissions: ["calendar.read", "calendar.write"] }).where(eq(manifestApps.id, apps[index]!.id)); }
  async function expire(index = 0) { await db.update(calendarConnections).set({ expiresAt: new Date(0) }).where(eq(calendarConnections.ownerId, users[index]!)); }
  async function prepare(index = 0) { const r = await http(users[index]!, path(index), "POST", event); assert.equal(r.status, 200); return r.data.confirmationToken as string; }
  async function cleanup() {
    await db.delete(manifestApps).where(inArray(manifestApps.ownerId, users));
    await db.delete(calendarOAuthStates).where(inArray(calendarOAuthStates.ownerId, users));
    await db.delete(calendarConnections).where(inArray(calendarConnections.ownerId, users));
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
  return { users, cfg, service, http, begin, connect, apps, path, grant, expire, prepare, cleanup, access, writes,
    runtimeSteps:(steps:unknown[])=>{runtimeSteps=steps;},modelRequest:()=>modelRequest,
    mode: (value: string) => { mode = value; }, configured: (value: boolean) => { configured = value; }, advance: (ms: number) => { clock += ms; },
    counts: () => ({ exchanges, refreshes, requests, revocations }) };
}

const appointment={kind:"calendarCreate",label:"Schedule",summary:"Manifest Demo Test",
  startLocal:"2026-11-30T10:00:00",endLocal:"2026-11-30T10:15:00",timeZone:"America/New_York"};
const calendarRead={kind:"calendarRead",label:"Read",timeMin:"2026-11-30T00:00:00-05:00",
  timeMax:"2026-12-01T00:00:00-05:00",timeZone:"America/New_York"};
test("signed-in conversational Calendar works for a novel legacy app without changing definition or records",async()=>{
  const h=await harness(),owner=h.users[0]!;
  try{
    await h.connect(owner,"calendar-command");
    const app=await createOwnedApp({...fixture,name:"Field shift",permissions:[]},owner,"Disposable novel app");
    const original=JSON.stringify(app.spec);
    const base=`/commands/apps/${app.id}/runtime`;
    const command="Schedule a 15-minute meeting tomorrow at 10 AM called Manifest Demo Test on my Google Calendar";
    h.runtimeSteps([appointment,calendarRead]);
    const input={command,activeScreenId:"home",timeZone:"America/New_York"};
    assert.equal((await h.http(owner,`${base}/plan`,"POST",input)).status,403,"OAuth is not an app tool grant");
    assert.equal(h.writes.length,0);assert.equal(h.counts().requests,0);
    assert.equal((await h.http(owner,`/main/apps/${app.id}`,"PATCH",{permissions:["calendar.read","calendar.write"]})).status,200);
    const review=await h.http(owner,`${base}/plan`,"POST",input);
    assert.equal(review.status,200);assert.equal(review.data.requiresConfirmation,true);
    assert.equal(review.data.steps[0].summary,"Manifest Demo Test");assert.equal(h.writes.length,0);
    assert.match(h.modelRequest()[0]!.content,/"connected":true/);
    assert.match(h.modelRequest()[0]!.content,/"timeZone":"America\/New_York"/);
    assert.ok(h.modelRequest().some(m=>m.role==="user"&&m.content===command));
    assert.ok(!JSON.stringify(h.modelRequest()).includes("access-calendar-command"),"tokens never enter model context");
    const body={planToken:review.data.planToken,confirmed:true};
    const results=await Promise.all([h.http(owner,`${base}/execute`,"POST",body),h.http(owner,`${base}/execute`,"POST",body)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    assert.equal(h.writes.length,1);assert.equal(h.writes[0].start.dateTime,"2026-11-30T15:00:00.000Z");
    assert.equal(h.writes[0].end.dateTime,"2026-11-30T15:15:00.000Z");
    const output=results.find(r=>r.status===200)!;
    assert.match(output.data.querySummaries[0],/Event created/);
    assert.match(output.data.querySummaries[1],/all day/);
    assert.equal(output.data.calendarPresentation.kind,"eventCreated");
    assert.equal(output.data.calendarPresentation.verifiedSaved,true);
    assert.equal(output.data.calendarPresentation.events[0].summary,"Manifest Demo Test");
    assert.equal(output.data.calendarPresentation.timeZone,"America/New_York");
    assert.ok(!JSON.stringify(output.data.calendarPresentation).includes("access-calendar-command"));
    const read=await h.http(owner,`/apps/${app.id}/calendar?timeMin=2026-11-30T00%3A00%3A00Z&timeMax=2026-12-02T00%3A00%3A00Z&pageToken=page-fixture`);
    assert.equal(read.status,200);assert.equal(read.data.events[0].allDay,true);
    assert.equal((await h.http(h.users[1]!,`/apps/${app.id}/calendar`)).status,404);
    assert.equal((await h.http(owner,`/apps/${app.id}/calendar?timeMin=invalid`)).status,400);
    assert.deepEqual(output.data.app.spec,JSON.parse(original));
    assert.equal(output.data.app.records.note,app.records.note);
    assert.equal((await h.http(h.users[1]!,`${base}/plan`,"POST",input)).status,404);
  }finally{await h.cleanup();}
});
test("conversational Calendar cancellation, missing confirmation, changed grants and replay never write",async()=>{
  const h=await harness(),owner=h.users[0]!,base=`/commands/apps/${h.apps[0]!.id}/runtime`;
  const input={command:"put a short appointment on my calendar",activeScreenId:"home",timeZone:"America/New_York"};
  try{
    await h.connect(owner,"cancel-test");await h.grant();h.runtimeSteps([appointment]);
    let review=await h.http(owner,`${base}/plan`,"POST",input);
    assert.equal(review.status,200);
    assert.equal((await h.http(owner,`${base}/execute`,"POST",{planToken:review.data.planToken,confirmed:false})).status,400);
    assert.equal((await h.http(owner,`${base}/execute`,"POST",{planToken:review.data.planToken,confirmed:false,cancelled:true})).status,200);
    assert.equal((await h.http(owner,`${base}/execute`,"POST",{planToken:review.data.planToken,confirmed:true})).status,409);
    review=await h.http(owner,`${base}/plan`,"POST",input);
    assert.equal(review.status,200);
    await h.http(owner,`/main/apps/${h.apps[0]!.id}`,"PATCH",{permissions:[]});
    assert.equal((await h.http(owner,`${base}/execute`,"POST",{planToken:review.data.planToken,confirmed:true})).status,409);
    assert.equal(h.writes.length,0);
  }finally{await h.cleanup();}
});
test("conversational Calendar provider failures consume attempts and configuration/disconnection fail closed",async()=>{
  const h=await harness(),owner=h.users[0]!,base=`/commands/apps/${h.apps[0]!.id}/runtime`;
  const input={command:"schedule my field visit",activeScreenId:"home",timeZone:"America/New_York"};
  try{
    await h.grant();h.runtimeSteps([appointment]);
    assert.equal((await h.http(owner,`${base}/plan`,"POST",input)).status,409);
    await h.connect(owner,"fail-test");
    h.configured(false);
    assert.equal((await h.http(owner,`${base}/plan`,"POST",input)).status,503);
    h.configured(true);
    const review=await h.http(owner,`${base}/plan`,"POST",input);
    assert.equal(review.status,200);h.mode("transport_error");
    const body={planToken:review.data.planToken,confirmed:true};
    assert.equal((await h.http(owner,`${base}/execute`,"POST",body)).status,502);
    const count=h.counts().requests;
    assert.equal((await h.http(owner,`${base}/execute`,"POST",body)).status,409);
    assert.equal(h.counts().requests,count,"no automatic or replayed Google write");
  }finally{await h.cleanup();}
});

test("Calendar encryption is authenticated and owner-bound; configuration fails closed", () => {
  const key = randomBytes(32), value = seal({ refresh: "private-token" }, "owner-a", key);
  assert.ok(!value.includes("private-token"));
  assert.deepEqual(unseal(value, "owner-a", key), { refresh: "private-token" });
  assert.throws(() => unseal(value, "owner-b", key), /cannot be opened/);
  assert.throws(() => unseal(value, "owner-a", randomBytes(32)), /cannot be opened/);
  assert.throws(() => unseal(value.slice(0, -5), "owner-a", key), /cannot be opened/);
  // No environment values are printed or changed.
  assert.ok(calendarConfig() === null || typeof calendarConfig()?.clientId === "string");
});

test("Calendar callback binds owner, browser, PKCE, expiration and one-use state; denial and provider failures are safe", async () => {
  const h = await harness(), a = h.users[0]!, b = h.users[1]!;
  try {
    let p = await h.begin(a);
    const [state] = await db.select().from(calendarOAuthStates).where(eq(calendarOAuthStates.hash, digest(p.state)));
    assert.ok(state); assert.notEqual(state.verifier, p.challenge);
    assert.equal(digest(unseal<string>(state.verifier, a, h.cfg.key)), p.challenge);
    assert.equal((await h.http(b, `/calendar/callback?state=${p.state}&code=a`, "GET", undefined, p.cookie)).status, 409);
    assert.equal((await h.http(a, `/calendar/callback?state=${p.state}&code=a`)).status, 409);
    assert.equal((await h.http(a, "/calendar/callback?state=invalid&code=a", "GET", undefined, p.cookie)).status, 409);
    assert.equal(h.counts().exchanges, 0);
    assert.equal((await h.http(a, `/calendar/callback?state=${p.state}&code=a`, "GET", undefined, p.cookie)).status, 303);
    assert.equal((await h.http(a, `/calendar/callback?state=${p.state}&code=a`, "GET", undefined, p.cookie)).status, 409);
    p = await h.begin(b); h.advance(600001);
    assert.equal((await h.http(b, `/calendar/callback?state=${p.state}&code=b`, "GET", undefined, p.cookie)).status, 409);
    p = await h.begin(b);
    assert.equal((await h.http(b, `/calendar/callback?state=${p.state}&error=access_denied`, "GET", undefined, p.cookie)).headers.get("location"), "/settings?calendar=denied");
    assert.equal((await h.service.status(b)).connected, false);
    assert.equal((await h.http(b, `/calendar/callback?state=${p.state}&code=b`, "GET", undefined, p.cookie)).status, 409);
    p = await h.begin(b);
    assert.equal((await h.http(b, `/calendar/callback?state=${p.state}`, "GET", undefined, p.cookie)).status, 400);
    assert.equal((await h.http(b, `/calendar/callback?state=${p.state}&code=b`, "GET", undefined, p.cookie)).status, 409);
    p = await h.begin(b); h.mode("exchange_error");
    assert.equal((await h.http(b, `/calendar/callback?state=${p.state}&code=b`, "GET", undefined, p.cookie)).status, 502);
    h.mode("ok");
    assert.equal((await h.http(b, `/calendar/callback?state=${p.state}&code=b`, "GET", undefined, p.cookie)).status, 409);
    p = await h.begin(b); h.mode("scope_denied");
    assert.equal((await h.http(b, `/calendar/callback?state=${p.state}&code=b`, "GET", undefined, p.cookie)).status, 403);
    assert.equal(h.counts().revocations, 1);
    h.mode("ok"); p = await h.begin(b); await h.service.disconnect(b);
    assert.equal((await h.http(b, `/calendar/callback?state=${p.state}&code=b`, "GET", undefined, p.cookie)).status, 409);
    assert.equal((await h.http("", "/calendar/connection")).status, 401);
    assert.equal((await h.http(a, "/calendar/connect", "POST", undefined, undefined, { "sec-fetch-site": "cross-site" })).status, 403);
  } finally { await h.cleanup(); }
});

test("Calendar callback redirects only to fixed destinations, even for an untrusted service result", async () => {
  const app = express();
  app.use((req, _res, next) => {
    const userId = req.get("x-test-user") || null;
    const auth = Object.assign(() => ({ userId, tokenType: "session_token" }), { [Symbol.for("@clerk/express.auth")]: true });
    Object.defineProperty(req, "auth", { value: auth, configurable: true });
    next();
  });
  app.use(createCalendarRouter({
    callback: async (_owner: string, _browser: string, state: string) =>
      state === "redirect-test" ? "//attacker.example/landing" : state,
  } as never));
  const server = app.listen(0);
  try {
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const redirectFor = async (state: string) => {
      const response = await fetch(`${origin}/calendar/callback?state=${encodeURIComponent(state)}`, {
        headers: { "x-test-user": "redirect-test-owner" }, redirect: "manual",
      });
      assert.equal(response.status, 303);
      return response.headers.get("location");
    };
    assert.equal(await redirectFor("connected"), "/settings?calendar=connected");
    assert.equal(await redirectFor("denied"), "/settings?calendar=denied");
    for (const unexpected of ["redirect-test", "https://attacker.example", "%2f%2fattacker.example", "../dashboard", "__proto__", "constructor", "connected&next=https://attacker.example", "connected\r\nLocation: https://attacker.example"]) {
      assert.equal(await redirectFor(unexpected), "/settings?calendar=error");
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test("Calendar reads and exact confirmed writes isolate two users; revoke, switch, expiry and replay invalidate confirmations", async () => {
  const h = await harness(), a = h.users[0]!, b = h.users[1]!;
  try {
    await h.connect(a, "alice"); await h.connect(b, "bob");
    assert.equal((await h.http(a, h.path())).status, 403, "declaration alone does not grant access");
    await h.grant(); await h.grant(1);
    assert.equal((await h.http(b, h.path())).status, 404);
    const readA = await h.http(a, h.path()), readB = await h.http(b, h.path(1));
    assert.equal(readA.data.events[0].id, "access-alice"); assert.equal(readB.data.events[0].id, "access-bob");
    const status = await h.http(a, "/calendar/connection");
    assert.deepEqual(Object.keys(status.data).sort(), ["account", "configured", "connected", "connectionId", "message"].sort());
    const [stored] = await db.select().from(calendarConnections).where(eq(calendarConnections.ownerId, a));
    assert.ok(stored.credentials && !stored.credentials.includes("access-alice"));
    assert.ok(!JSON.stringify(buildEditContext(h.apps[0]!)).includes("access-alice"));
    let token = await h.prepare(); assert.equal(h.writes.length, 0);
    assert.equal((await h.http(b, h.path(1), "POST", { confirmationToken: token })).status, 409);
    const created = await h.http(a, h.path(), "POST", { confirmationToken: token, summary: "tampered title" });
    assert.equal(created.data.status, "created"); assert.equal(h.writes[0].summary, event.summary);
    assert.equal(h.writes.length, 1);
    assert.equal((await h.http(a, h.path(), "POST", { confirmationToken: token })).status, 409);
    token = await h.prepare();
    await db.update(manifestConfirmations).set({ expiresAt: new Date(0) }).where(eq(manifestConfirmations.token, token));
    assert.equal((await h.http(a, h.path(), "POST", { confirmationToken: token })).status, 409);
    token = await h.prepare();
    assert.equal((await h.http(a, `/main/apps/${h.apps[0]!.id}`, "PATCH", { permissions: [] })).status, 200);
    assert.equal((await h.http(a, h.path(), "POST", { confirmationToken: token })).status, 403);
    await h.grant();
    assert.equal((await h.http(a, h.path(), "POST", { confirmationToken: token })).status, 409, "regrant does not revive confirmation");
    token = await h.prepare(); const oldGeneration = (await h.service.status(a)).connectionId;
    await h.connect(a, "alice-other");
    assert.notEqual((await h.service.status(a)).connectionId, oldGeneration);
    assert.equal((await h.http(a, h.path(), "POST", { confirmationToken: token })).status, 409);
    token = await h.prepare();
    const gone = await h.http(a, "/calendar/connection", "DELETE"); assert.equal(gone.data.revoked, true);
    assert.equal((await h.http(a, h.path())).status, 409); assert.equal((await h.service.status(b)).connected, true);
    await h.connect(a, "alice-other");
    assert.equal((await h.http(a, h.path(), "POST", { confirmationToken: token })).status, 409);
    token = await h.prepare();
    const simultaneous = await Promise.all([h.http(a, h.path(), "POST", { confirmationToken: token }), h.http(a, h.path(), "POST", { confirmationToken: token })]);
    assert.deepEqual(simultaneous.map(r => r.status).sort(), [200, 409]);
    assert.equal(h.writes.length, 2);
    h.mode("revoke_error");
    const revocation = await h.service.disconnect(a); assert.equal(revocation.revoked, false); assert.match(revocation.message, /Google Account permissions/);
    assert.equal((await h.service.status(a)).connected, false);
  } finally { await h.cleanup(); }
});

test("Calendar refresh, revocation, provider errors and ambiguous writes fail safely without automatic writes or retries", async () => {
  const h = await harness(), a = h.users[0]!;
  try {
    await h.connect(a, "alice"); await h.grant(); await h.expire();
    const concurrent = await Promise.all([h.http(a, h.path()), h.http(a, h.path())]);
    assert.ok(concurrent.every(r => r.status === 200)); assert.equal(h.counts().refreshes, 1);
    assert.ok(h.access.every(token => token === "renewed-refresh-alice"));
    await h.expire(); h.mode("refresh_error");
    assert.equal((await h.http(a, h.path())).status, 502); assert.equal((await h.service.status(a)).connected, true);
    h.mode("refresh_revoked"); const token = await h.prepare();
    assert.equal((await h.http(a, h.path(), "POST", { confirmationToken: token })).status, 409);
    assert.equal((await h.service.status(a)).connected, false);
    h.mode("ok"); await h.connect(a, "alice");
    assert.equal((await h.http(a, h.path(), "POST", { confirmationToken: token })).status, 409);
    for (const mode of ["provider_error", "forbidden", "transport_error", "malformed_write"]) {
      const pending = await h.prepare(); h.mode(mode); const count = h.counts().requests;
      assert.equal((await h.http(a, h.path(), "POST", { confirmationToken: pending })).status, 502, mode);
      assert.equal(h.counts().requests, count + 1, "write never retries");
      h.mode("ok");
      assert.equal((await h.http(a, h.path(), "POST", { confirmationToken: pending })).status, 409, "failed writes consume confirmation");
    }
    h.mode("unauthorized"); assert.equal((await h.http(a, h.path())).status, 409);
    assert.equal((await h.service.status(a)).connected, false);
    h.configured(false);
    assert.equal((await h.http(a, "/calendar/connection")).data.configured, false);
    assert.equal((await h.http(a, "/calendar/connect", "POST")).status, 503);
    assert.equal((await h.http(a, h.path())).status, 503);
  } finally { await h.cleanup(); }
});

test("Pool-capacity Calendar and app-update requests cannot deadlock or block unrelated queries", { timeout: 15000 }, async () => {
  const h = await harness(), a = h.users[0]!;
  const previousTimeout = pool.options.connectionTimeoutMillis;
  // Bound pool acquisition even on regression so failed requests can roll back and clean up.
  pool.options.connectionTimeoutMillis = 2500;
  const capacity = pool.options.max ?? 10;
  const acquire = () => pool.connect();
  let blocker: Awaited<ReturnType<typeof acquire>> | undefined;
  const requests: Array<Promise<{ status: number }>> = [];
  try {
    await h.grant(); h.configured(false);
    for (const method of ["GET", "PATCH"]) {
      blocker = await pool.connect();
      await blocker.query("select pg_advisory_lock(78123, hashtext($1))", [a]);
      for (let index = 0; index < capacity * 2; index++) {
        requests.push(method === "GET"
          ? h.http(a, h.path())
          : h.http(a, `/main/apps/${h.apps[0]!.id}`, "PATCH", { favorite: index % 2 === 0 }));
      }
      // Ensure transactions really fill the pool behind the owner lock before releasing it.
      const deadline = Date.now() + 1500;
      while (pool.waitingCount === 0 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
      assert.ok(pool.waitingCount > 0, "test saturated the pool");
      const unrelated = db.select({ id: manifestApps.id }).from(manifestApps).where(eq(manifestApps.ownerId, h.users[1]!)).execute();
      await blocker.query("select pg_advisory_unlock(78123, hashtext($1))", [a]);
      blocker.release(); blocker = undefined;
      const results = await Promise.all(requests.splice(0));
      assert.ok(results.every(result => result.status === (method === "GET" ? 503 : 200)), `${method} completed without pool timeout`);
      assert.equal((await unrelated).length, 1, "unrelated user's database query completed");
    }
  } finally {
    if (blocker) {
      await blocker.query("select pg_advisory_unlock(78123, hashtext($1))", [a]);
      blocker.release();
    }
    await Promise.allSettled(requests);
    pool.options.connectionTimeoutMillis = previousTimeout;
    await h.cleanup();
  }
});

test("Google adapter uses fixed HTTPS endpoints, PKCE and headers; tokens and provider errors never escape", async () => {
  const original = globalThis.fetch, cfg: CalendarConfig = { clientId: "mock-id", clientSecret: "sensitive-secret", redirectUri: "https://example.test/api/manifest/calendar/callback", key: randomBytes(32) };
  let mode = "tokens";
  globalThis.fetch = (async (url: any, init: any) => {
    assert.match(String(url), /^https:\/\/(oauth2\.googleapis\.com|openidconnect\.googleapis\.com|www\.googleapis\.com)\//);
    assert.equal(init.redirect, "error"); assert.ok(init.signal);
    if (mode === "transport") throw new Error("sensitive-secret raw transport URL");
    if (mode === "invalid_grant") return Response.json({ error: "invalid_grant", detail: "private" }, { status: 400 });
    if (mode === "bad") return Response.json({ error: "private-secret-provider-error" }, { status: 500 });
    if (mode === "malformed") return Response.json({ access_token: "private" });
    if (mode === "account") return Response.json({ sub: "account-id", email: "mock@example.test", email_verified: true });
    if (mode === "request") { assert.equal(init.headers.Authorization, "Bearer mock-access"); return Response.json({ items: [] }); }
    if (mode === "revoke") { assert.ok(init.body.get("token")); return new Response("", { status: 200 }); }
    assert.equal(init.body.get("client_secret"), cfg.clientSecret);
    if (init.body.get("grant_type") === "authorization_code") assert.equal(init.body.get("code_verifier"), "verifier");
    return Response.json({ access_token: "mock-access", refresh_token: "mock-refresh", token_type: "Bearer", expires_in: 3600, scope: calendarScope });
  }) as typeof fetch;
  try {
    const url = new URL(googleCalendarProvider.authorization(cfg, "state", "challenge"));
    assert.equal(url.origin, "https://accounts.google.com"); assert.equal(url.searchParams.get("code_challenge"), "challenge");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.ok(!url.toString().includes(cfg.clientSecret));
    await googleCalendarProvider.exchange(cfg, "code", "verifier"); await googleCalendarProvider.refresh(cfg, "mock-refresh");
    mode = "account"; assert.equal((await googleCalendarProvider.account("mock-access")).subject, "account-id");
    mode = "request"; assert.equal((await googleCalendarProvider.request("mock-access", "/calendar/v3/calendars/primary/events")).ok, true);
    mode = "invalid_grant"; await assert.rejects(googleCalendarProvider.refresh(cfg, "mock-refresh"), CalendarAuthorizationError);
    mode = "malformed"; await assert.rejects(googleCalendarProvider.exchange(cfg, "code", "verifier"), /invalid authorization response/);
    for (mode of ["bad", "transport"]) {
      await assert.rejects(googleCalendarProvider.exchange(cfg, "code", "verifier"), (error: any) => !/sensitive-secret|private-secret/.test(error.message));
    }
    mode = "revoke"; assert.equal(await googleCalendarProvider.revoke("mock-refresh"), true);
    mode = "transport"; assert.equal(await googleCalendarProvider.revoke("mock-refresh"), false);
  } finally { globalThis.fetch = original; }
});
