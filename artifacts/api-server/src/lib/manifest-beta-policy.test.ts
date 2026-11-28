import test from "node:test";
import assert from "node:assert/strict";
import { betaPolicy, betaTesterAllowed } from "./manifest-beta-rules.ts";

test("production beta defaults closed when tester and usage settings are missing", () => {
  const env = { NODE_ENV: "production" } as NodeJS.ProcessEnv;
  assert.equal(betaPolicy(env).enabled, false);
  assert.equal(betaTesterAllowed("user_1", undefined), false);
  assert.equal(betaTesterAllowed(null, "user_1"), false);
});

test("beta tester allowlist matches exact authenticated IDs only", () => {
  assert.equal(betaTesterAllowed("user_1", "user_1,user_2"), true);
  assert.equal(betaTesterAllowed("user_10", "user_1,user_2"), false);
  assert.equal(betaTesterAllowed(" user_2 ", "user_1\nuser_2"), true);
});

test("daily credits require an explicit production switch and positive integer cap", () => {
  const base = {
    NODE_ENV: "production",
    MANIFEST_BETA_BILLABLES_ENABLED: "true",
    MANIFEST_BETA_GLOBAL_DAILY_CREDITS: "100",
  } as NodeJS.ProcessEnv;
  assert.equal(betaPolicy({ ...base, MANIFEST_BETA_DAILY_CREDITS: "10" }).enabled, true);
  assert.equal(betaPolicy({ ...base, MANIFEST_BETA_DAILY_CREDITS: "0" }).enabled, false);
  assert.equal(betaPolicy({ ...base, MANIFEST_BETA_DAILY_CREDITS: "10.5" }).enabled, false);
  assert.equal(betaPolicy({ ...base, MANIFEST_BETA_DAILY_CREDITS: "101" }).enabled, false);
  assert.equal(betaPolicy({ ...base, MANIFEST_BETA_GLOBAL_DAILY_CREDITS: undefined }).enabled, false);
  assert.equal(betaPolicy({ ...base, MANIFEST_BETA_BILLABLES_ENABLED: "false", MANIFEST_BETA_DAILY_CREDITS: "10" }).enabled, false);
});
