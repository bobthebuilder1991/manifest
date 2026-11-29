import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { pool } from "@workspace/db";
import { createBetaControls } from "./manifest-beta-policy";
import { betaTesterAllowed } from "./manifest-beta-rules";
import { betaStorageDiagnostic, inspectBetaStorage, type StorageQuery } from "./manifest-beta-storage";
import { HttpError } from "./manifest-service";
import { createHealthRouter } from "../routes/health";

const env = { NODE_ENV: "production", MANIFEST_BETA_BILLABLES_ENABLED: "true",
  MANIFEST_BETA_DAILY_CREDITS: "7", MANIFEST_BETA_GLOBAL_DAILY_CREDITS: "7" };

test("production beta storage and independent-instance HTTP concurrency", { timeout: 30000 }, async t => {
  assert.notEqual(process.env.NODE_ENV, "production", "Test fixture DDL must never target a deployed production process");
  const schema = `beta_test_${randomUUID().replaceAll("-", "")}`;
  // Only a new disposable development schema is mutated; public app data and
  // actual usage/lease rows are never changed by this test.
  await pool.query(`CREATE SCHEMA "${schema}"`);
  const one = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}`, max: 3, connectionTimeoutMillis: 3000, statement_timeout: 5000 });
  const two = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}`, max: 3, connectionTimeoutMillis: 3000, statement_timeout: 5000 });
  const a = createBetaControls(drizzle(one)), b = createBetaControls(drizzle(two));
  const query: StorageQuery = text => one.query(text);
  const reset = () => one.query("TRUNCATE manifest_operation_leases, manifest_usage_windows");
  try {
    await one.query("CREATE TABLE manifest_operation_leases (LIKE public.manifest_operation_leases INCLUDING ALL)");
    await one.query("CREATE TABLE manifest_usage_windows (LIKE public.manifest_usage_windows INCLUDING ALL)");

    await t.test("read-only readiness validates applied schema and does not consume usage", async () => {
      assert.deepEqual(await inspectBetaStorage(query), { ready: true });
      const { rows } = await one.query("SELECT count(*)::int AS n FROM manifest_usage_windows");
      assert.equal(rows[0].n, 0);
    });
    await t.test("production readiness HTTP fails for missing schema even when SELECT 1 succeeds", async () => {
      const app = express();
      app.use(createHealthRouter({
        database: () => one.query("SELECT 1"),
        betaStorage: () => inspectBetaStorage(query),
        production: () => true,
      }));
      const server = app.listen(0, "127.0.0.1");
      await new Promise<void>(resolve => server.once("listening", resolve));
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      try {
        assert.equal((await fetch(`${origin}/readyz`)).status, 200);
        await one.query("ALTER TABLE manifest_operation_leases RENAME TO hidden_readiness_leases");
        try {
          assert.equal((await fetch(`${origin}/healthz`)).status, 200);
          const response = await fetch(`${origin}/readyz`);
          assert.equal(response.status, 503);
          assert.deepEqual(await response.json(), { status: "not_ready", betaStorage: "schema_missing" });
        } finally { await one.query("ALTER TABLE hidden_readiness_leases RENAME TO manifest_operation_leases"); }
        assert.equal((await fetch(`${origin}/readyz`)).status, 200);
      } finally {
        await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
      }
    });
    await t.test("missing storage fails closed before any work and reports schema action", async () => {
      await one.query("ALTER TABLE manifest_operation_leases RENAME TO hidden_leases");
      try {
        assert.deepEqual(await inspectBetaStorage(query), { ready: false, reason: "schema_missing" });
        await assert.rejects(a.acquireBetaOperationLease("tester", env),
          (error: unknown) => error instanceof HttpError && error.status === 503 && /schema.*Publish/.test(error.message));
      } finally { await one.query("ALTER TABLE hidden_leases RENAME TO manifest_operation_leases"); }
    });
    await t.test("missing column is detected by readiness", async () => {
      await one.query("ALTER TABLE manifest_operation_leases RENAME COLUMN expires_at TO hidden_expiry");
      try {
        assert.deepEqual(await inspectBetaStorage(query), { ready: false, reason: "schema_incompatible" });
      } finally { await one.query("ALTER TABLE manifest_operation_leases RENAME COLUMN hidden_expiry TO expires_at"); }
    });
    await t.test("missing composite primary key cannot report ready", async () => {
      const { rows } = await one.query("SELECT conname FROM pg_constraint WHERE conrelid='manifest_usage_windows'::regclass AND contype='p'");
      const name = String(rows[0].conname);
      assert.match(name, /^[a-zA-Z0-9_]+$/);
      await one.query(`ALTER TABLE manifest_usage_windows DROP CONSTRAINT "${name}"`);
      try {
        assert.deepEqual(await inspectBetaStorage(query), { ready: false, reason: "schema_incompatible" });
      } finally { await one.query(`ALTER TABLE manifest_usage_windows ADD CONSTRAINT "${name}" PRIMARY KEY (owner_id, "window")`); }
    });
    await t.test("permissions and connection failures are classified without raw error contents", async () => {
      const denied: StorageQuery = async text => {
        if (text.includes("has_table_privilege")) return { rows: [{ leases: false, usage: true }] };
        return query(text);
      };
      assert.deepEqual(await inspectBetaStorage(denied), { ready: false, reason: "permission_denied" });
      for (const [code, reason] of [["42501", "permission_denied"], ["08006", "database_unavailable"], ["42P01", "schema_missing"]]) {
        const wrapped = new Error("private SQL parameters must not escape", { cause: { code, password: "test-only-not-a-credential" } });
        assert.deepEqual(betaStorageDiagnostic(wrapped), { sqlState: code, reason });
      }
    });
    await t.test("disabled or malformed production limits create no leases or credits", async () => {
      for (const overrides of [{ MANIFEST_BETA_BILLABLES_ENABLED: "false" }, { MANIFEST_BETA_DAILY_CREDITS: "0" }, { MANIFEST_BETA_GLOBAL_DAILY_CREDITS: undefined }]) {
        await assert.rejects(a.acquireBetaOperationLease("tester", { ...env, ...overrides }), /disabled/);
        await assert.rejects(a.consumeBetaCredits("tester", 2, { ...env, ...overrides }), /disabled/);
      }
      const { rows } = await one.query("SELECT count(*)::int AS n FROM manifest_operation_leases");
      assert.equal(rows[0].n, 0);
    });
    await t.test("HTTP requests across independent instances enforce exact auth, allowlist and two-user leases", async () => {
      const held: string[] = [];
      let work = 0;
      const servers = [a, b].map(controls => {
        const app = express();
        app.post("/operation", async (req, res) => {
          // Fixture identity only. Production identity continues to come from
          // verified Clerk sessions; no authentication bypass is added there.
          const user = req.get("x-fixture-user");
          if (!user) { res.sendStatus(401); return; }
          if (!betaTesterAllowed(user, "allowed")) { res.sendStatus(403); return; }
          try {
            const lease = await controls.acquireBetaOperationLease(user, env);
            held.push(lease!); work++;
            res.status(200).json({ accepted: true });
          } catch (error) {
            res.status(error instanceof HttpError ? error.status : 500).json({ accepted: false });
          }
        });
        return app.listen(0, "127.0.0.1");
      });
      try {
        await Promise.all(servers.map(server => server.listening ? Promise.resolve() : new Promise<void>(resolve => server.once("listening", resolve))));
        const request = (index: number, user?: string) => fetch(`http://127.0.0.1:${(servers[index]!.address() as AddressInfo).port}/operation`,
          { method: "POST", headers: user ? { "x-fixture-user": user } : {}, signal: AbortSignal.timeout(10000) });
        assert.equal((await request(0)).status, 401);
        assert.equal((await request(1, "allowed-other")).status, 403);
        assert.equal(work, 0);
        const responses = await Promise.all(Array.from({ length: 16 }, (_, i) => request(i % 2, "allowed")));
        assert.equal(responses.filter(r => r.status === 200).length, 2);
        assert.equal(responses.filter(r => r.status === 429).length, 14);
        assert.equal(work, 2);
        for (const id of held) await b.releaseBetaOperationLease(id, env);
        assert.equal((await request(1, "allowed")).status, 200);
      } finally {
        await Promise.all(servers.map(server => new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve()))));
        await reset();
      }
    });
    await t.test("global concurrency stays at twelve across users and separate pools", async () => {
      const results = await Promise.allSettled(Array.from({ length: 20 }, (_, i) =>
        (i % 2 ? a : b).acquireBetaOperationLease(`tester-${i}`, env)));
      assert.equal(results.filter(r => r.status === "fulfilled").length, 12);
      assert.equal(results.filter(r => r.status === "rejected" && r.reason.status === 429).length, 8);
      await reset();
    });
    await t.test("expired leases are reclaimed but active leases survive a new instance", async () => {
      const id = await a.acquireBetaOperationLease("tester", env);
      await one.query("INSERT INTO manifest_operation_leases VALUES ($1, $2, now() - interval '1 second')", [randomUUID(), "tester"]);
      const second = await b.acquireBetaOperationLease("tester", env);
      await assert.rejects(b.acquireBetaOperationLease("tester", env), (e: unknown) => e instanceof HttpError && e.status === 429);
      await a.releaseBetaOperationLease(id!, env); await b.releaseBetaOperationLease(second!, env);
    });
    await t.test("concurrent per-user credit reservations cannot overspend seven-unit quota", async () => {
      const results = await Promise.allSettled(Array.from({ length: 12 }, (_, i) =>
        (i % 2 ? a : b).consumeBetaCredits("tester", 2, env)));
      assert.equal(results.filter(r => r.status === "fulfilled").length, 3);
      assert.equal(results.filter(r => r.status === "rejected" && r.reason.status === 429).length, 9);
      const { rows } = await one.query("SELECT credits_used FROM manifest_usage_windows ORDER BY owner_id");
      assert.deepEqual(rows.map(r => r.credits_used), [6, 6]);
      await reset();
    });
    await t.test("global quota conflicts roll back the per-user reservation atomically", async () => {
      const results = await Promise.allSettled(Array.from({ length: 12 }, (_, i) =>
        (i % 2 ? a : b).consumeBetaCredits(`tester-${i}`, 2, env)));
      assert.equal(results.filter(r => r.status === "fulfilled").length, 3);
      const { rows } = await one.query("SELECT owner_id, credits_used FROM manifest_usage_windows");
      assert.equal(rows.length, 4, "only three users plus global; failed reservations leave no rows");
      assert.ok(rows.every(r => r.credits_used === (r.owner_id === "__manifest_global_beta__" ? 6 : 2)));
      await b.consumeBetaCredits("export-only", 1, env);
      await assert.rejects(a.consumeBetaCredits("overflow", 1, env), (e: unknown) => e instanceof HttpError && e.status === 429);
      await reset();
    });
    await t.test("missing usage table never falls back to in-memory accounting", async () => {
      await one.query("ALTER TABLE manifest_usage_windows RENAME TO hidden_usage");
      try {
        await assert.rejects(a.consumeBetaCredits("tester", 2, env),
          (e: unknown) => e instanceof HttpError && e.status === 503 && /schema/.test(e.message));
      } finally { await one.query("ALTER TABLE hidden_usage RENAME TO manifest_usage_windows"); }
    });
  } finally {
    await one.end(); await two.end();
    await pool.query(`DROP SCHEMA "${schema}" CASCADE`);
    await pool.end();
  }
});
