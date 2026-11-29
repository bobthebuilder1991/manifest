import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildNativeHub } from "./build-native-hub.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
async function payload(directory, prefix = "") {
  const files = {};
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name), name = prefix + entry.name;
    if (entry.isDirectory()) Object.assign(files, await payload(path, name + "/"));
    else files[name] = createHash("sha256").update(await readFile(path)).digest("hex");
  }
  return files;
}
test("native package browser payload is identical under development/production and restores the caller environment", { timeout: 120_000 }, async () => {
  const original = process.env.NODE_ENV, builds = [];
  try {
    for (const environment of ["development", "production"]) {
      process.env.NODE_ENV = environment;
      const output = join(root, "generated-artifacts/native-hub-env-test", environment);
      await buildNativeHub(output);
      assert.equal(process.env.NODE_ENV, environment);
      const files = await payload(join(output, "dist"));
      assert.ok(Object.keys(files).some(name => name.endsWith(".js")));
      assert.ok(Object.keys(files).some(name => name.endsWith(".css")));
      for (const name of Object.keys(files).filter(name => name.endsWith(".js") || name.endsWith(".css"))) {
        const text = await readFile(join(output, "dist", name), "utf8");
        assert.doesNotMatch(text, /process\.env\.NODE_ENV|\.jsxDEV\(|fonts\.googleapis\.com/);
      }
      builds.push(files);
    }
    assert.deepEqual(builds[0], builds[1]);
  } finally {
    if (original === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = original;
  }
});
