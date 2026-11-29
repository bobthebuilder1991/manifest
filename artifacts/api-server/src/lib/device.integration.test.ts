import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool, db, manifestApps } from "@workspace/db";
import { eq } from "drizzle-orm";
import express, { type Request, type Response, type NextFunction } from "express";
import type { AddressInfo } from "node:net";
import { AppSpecSchema } from "@workspace/manifest-runtime";
import { createDevicePairing, devicePairing, PAIR_TTL, DEVICE_TTL } from "./device-pairing";
import { HttpError, createOwnedApp, ownedApp } from "./manifest-service";
import { deviceRouter, deviceRouteAllowed } from "../routes/device";
import { manifestRouter } from "../routes/manifest";

const ids: string[] = [], owner = "device_qa_" + randomUUID();
async function begin(service = devicePairing) { const pair = await service.begin(); ids.push(pair.deviceId); return pair; }
async function paired(consent: boolean) {
  const pair = await begin(); await devicePairing.approve(owner, pair.userCode, consent);
  const result = await devicePairing.redeem(pair.deviceId, pair.deviceSecret);
  assert.equal(result.status, "paired"); return { pair, token: result.token! };
}
test("device challenge grants no access, stores only hashes, and never stores plaintext credentials", async () => {
  const p = await begin();
  assert.equal(p.userCode.length, 8); assert.equal(p.deviceSecret.length, 43);
  assert.equal(Date.parse(p.expiresAt) > Date.now(), true);
  assert.equal((await devicePairing.redeem(p.deviceId, p.deviceSecret)).status, "pending");
  const row = (await pool.query("SELECT * FROM manifest_device_links WHERE id=$1", [p.deviceId])).rows[0];
  const stored = JSON.stringify(row);
  assert.equal(stored.includes(p.deviceSecret), false); assert.equal(stored.includes(p.userCode), false);
  assert.equal(row.owner_id, null); assert.equal(row.session_hash, null);
  await assert.rejects(devicePairing.authenticate(p.deviceSecret), e => e instanceof HttpError && e.status === 401);
});
test("approval is explicit, owner-bound and cannot be replaced by another owner", async () => {
  const p = await begin(); const session = await devicePairing.approve(owner, p.userCode.toLowerCase(), false);
  assert.equal(session.microphoneConsent, false);
  await assert.rejects(devicePairing.approve(owner + "_other", p.userCode, true), e => e instanceof HttpError && e.status === 409);
  assert.equal((await devicePairing.list(owner + "_other")).some(s => s.id === p.deviceId), false);
  await assert.rejects(devicePairing.revoke(owner + "_other", p.deviceId), e => e instanceof HttpError && e.status === 404);
});
test("simultaneous approvals have one winner and simultaneous redemption delivers a credential only once", async () => {
  const p = await begin();
  const approvals = await Promise.allSettled([devicePairing.approve(owner, p.userCode, true), devicePairing.approve(owner + "_other", p.userCode, false)]);
  assert.equal(approvals.filter(r => r.status === "fulfilled").length, 1);
  await assert.rejects(devicePairing.redeem(p.deviceId, "x".repeat(43)), e => e instanceof HttpError && e.status === 410);
  const attempts = await Promise.allSettled([devicePairing.redeem(p.deviceId, p.deviceSecret), devicePairing.redeem(p.deviceId, p.deviceSecret)]);
  assert.equal(attempts.filter(r => r.status === "fulfilled").length, 1);
  const first = attempts.find(r => r.status === "fulfilled") as PromiseFulfilledResult<Awaited<ReturnType<typeof devicePairing.redeem>>>;
  assert.ok(first.value.token);
  const stored = JSON.stringify((await pool.query("SELECT * FROM manifest_device_links WHERE id=$1", [p.deviceId])).rows[0]);
  assert.equal(stored.includes(first.value.token), false);
  await assert.rejects(devicePairing.redeem(p.deviceId, p.deviceSecret), e => e instanceof HttpError && e.status === 409);
});
test("pairing expiry denies both approval and redemption with an injected clock, not a sleep", async () => {
  let clock = Date.now(); const service = createDevicePairing(pool, () => clock);
  const a = await begin(service), b = await begin(service); await service.approve(owner, b.userCode, true);
  clock += PAIR_TTL + 1;
  await assert.rejects(service.approve(owner, a.userCode, true), e => e instanceof HttpError && e.status === 410);
  await assert.rejects(service.redeem(b.deviceId, b.deviceSecret), e => e instanceof HttpError && e.status === 410);
});
test("sessions expire after one hour and revocation immediately rejects further device access", async () => {
  let clock = Date.now(); const service = createDevicePairing(pool, () => clock);
  const p = await begin(service); await service.approve(owner, p.userCode, true);
  const access = await service.redeem(p.deviceId, p.deviceSecret);
  const principal = await service.authenticate(access.token!); assert.equal(principal.ownerId, owner);
  clock += DEVICE_TTL + 1;
  await assert.rejects(service.authenticate(access.token!), e => e instanceof HttpError && e.status === 401);
  const q = await paired(true); await devicePairing.revoke(owner, q.pair.deviceId);
  await assert.rejects(devicePairing.authenticate(q.token), e => e instanceof HttpError && e.status === 401);
});

function harness() {
  const app = express(); app.use(express.json());
  app.use("/api/device", deviceRouter);
  // Test-only Clerk claims; this code is never imported by the application.
  app.use((req, _res, next) => {
    const userId = req.get("x-test-user") ?? null;
    Object.defineProperty(req, "auth", { value: Object.assign(() => ({ userId, tokenType: "session_token" }),
      { [Symbol.for("@clerk/express.auth")]: true }) }); next();
  });
  app.use("/api/manifest", manifestRouter);
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(err instanceof HttpError ? err.status : 400).json({ error: err instanceof HttpError ? err.message : "Invalid input" });
  });
  const server = app.listen(0, "127.0.0.1");
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo)?.port}`, server };
}
async function withServer(work: (origin: string) => Promise<void>) {
  const h = harness(); await new Promise<void>(r => h.server.once("listening", r));
  const origin = `http://127.0.0.1:${(h.server.address() as AddressInfo).port}`;
  try { await work(origin); } finally { await new Promise<void>((r, j) => h.server.close(e => e ? j(e) : r())); }
}
test("companion approval requires real session claims, explicit approval and same-origin writes", async () => {
  await withServer(async origin => {
    const p = await begin(), path = origin + "/api/manifest/device/approve";
    const post = (headers: Record<string, string>, approved = true) => fetch(path, { method: "POST",
      headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ userCode: p.userCode, microphoneConsent: false, approved }) });
    assert.equal((await post({})).status, 401);
    assert.equal((await post({ "x-test-user": owner, "sec-fetch-site": "cross-site" })).status, 403);
    assert.equal((await post({ "x-test-user": owner }, false)).status, 400);
    assert.equal((await post({ "x-test-user": owner })).status, 200);
  });
});
test("device namespace is cookie-free, owner-scoped and does not trust a client-supplied owner", async () => {
  const spec = AppSpecSchema.parse({ schemaVersion: 1, name: "Device scope", description: "Disposable isolation test", category: "Utilities", permissions: [],
    screens: [{ id: "home", title: "Samples", blocks: [{ id: "count", type: "counter", label: "Samples", initial: 0 }] }] });
  const a = await createOwnedApp(spec, owner, "Disposable native pairing test");
  const b = await createOwnedApp(spec, owner + "_other", "Disposable native pairing isolation test");
  const access = await paired(true);
  try { await withServer(async origin => {
    const path = origin + "/api/device/runtime/apps";
    assert.equal((await fetch(path, { headers: { cookie: "session=fake", "x-test-user": owner } })).status, 401);
    const headers = { "X-Manifest-Device-Token": access.token, "x-test-user": owner + "_other", origin: "https://host.example" };
    const list = await fetch(path, { headers }); assert.equal(list.status, 200);
    assert.equal(list.headers.get("access-control-allow-origin"), "*");
    assert.equal(list.headers.has("access-control-allow-credentials"), false);
    const apps = await list.json() as Array<{ id: string }>;
    assert.equal(apps.some(x => x.id === a.id), true); assert.equal(apps.some(x => x.id === b.id), false);
    assert.equal((await fetch(path + "/" + b.id, { headers })).status, 404);
    const update = await fetch(path + "/" + a.id + "/action", { method: "POST", headers: {
      ...headers, "content-type": "application/json", "sec-fetch-site": "cross-site" }, body: JSON.stringify({ action: "increment", blockId: "count" }) });
    assert.equal(update.status, 200); assert.equal((await ownedApp(a.id, owner)).records.count, 1);
    assert.equal((await ownedApp(b.id, owner + "_other")).records.count, 0);
  }); } finally { await db.delete(manifestApps).where(eq(manifestApps.id, a.id)); await db.delete(manifestApps).where(eq(manifestApps.id, b.id)); }
});
test("restricted device transport denies OAuth, new grants, public sharing, deletion and standalone planner access", () => {
  const id = randomUUID();
  for (const [method, path] of [["POST", "/calendar/connect"], ["DELETE", "/calendar/connection"], ["POST", `/apps/${id}/grant`],
    ["DELETE", `/apps/${id}`], ["POST", `/apps/${id}/share`], ["POST", "/runtime/standalone-plan"],
    ["POST", "/device/approve"], ["GET", "/summary"], ["POST", `/apps/${id}/rollback`]]) assert.equal(deviceRouteAllowed(method!, path!), false);
  for (const path of ["/hub/plan", "/compose", "/transcribe", `/apps/${id}/runtime/plan`, `/apps/${id}/runtime/execute`, `/apps/${id}/validate`, `/apps/${id}/export`])
    assert.equal(deviceRouteAllowed("POST", path), true);
});
test("device recording requires pairing consent and management endpoints cannot be reached with a device token", async () => {
  const a = await paired(false);
  await withServer(async origin => {
    const headers = { "X-Manifest-Device-Token": a.token };
    assert.equal((await fetch(origin + "/api/device/runtime/transcribe", { method: "POST", headers })).status, 403);
    assert.equal((await fetch(origin + "/api/device/runtime/device/approve", { method: "POST", headers })).status, 403);
    assert.equal((await fetch(origin + "/api/manifest/device/sessions", { headers })).status, 401);
    assert.equal((await fetch(origin + "/api/device/session", { method: "DELETE", headers })).status, 204);
    assert.equal((await fetch(origin + "/api/device/session", { headers })).status, 401);
  });
});
test.after(async () => { for (const id of ids) await pool.query("DELETE FROM manifest_device_links WHERE id=$1", [id]); });
