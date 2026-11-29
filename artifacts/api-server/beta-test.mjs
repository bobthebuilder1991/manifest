import { build } from "esbuild";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const directory = fileURLToPath(new URL(".", import.meta.url));
const output = fileURLToPath(new URL("./dist/beta-verification.mjs", import.meta.url));
await build({
  absWorkingDir: directory,
  entryPoints: ["src/lib/manifest-beta-storage.integration.test.ts"],
  outfile: output, platform: "node", format: "esm", bundle: true,
  external: ["sharp", "esbuild", "pg-native", "@replit/connectors-sdk", "pino"],
  banner: { js: 'import {createRequire as bannerRequire} from "node:module";globalThis.require=bannerRequire(import.meta.url);' },
});
const child = spawn(process.execPath, ["--test", output], { cwd: directory, env: process.env, stdio: "inherit" });
child.on("exit", code => process.exit(code ?? 1));
