import { build } from "esbuild";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const directory = fileURLToPath(new URL(".", import.meta.url));
const output = fileURLToPath(new URL("./dist/audio-verification.mjs", import.meta.url));
await build({
  absWorkingDir: directory, entryPoints: ["src/lib/dictation-transcription.test.ts"], outfile: output,
  platform: "node", format: "esm", bundle: true, external: ["pg-native"],
  banner: { js: 'import {createRequire as bannerRequire} from "node:module";globalThis.require=bannerRequire(import.meta.url);' },
});
const child = spawn(process.execPath, ["--test", output], { cwd: directory, env: process.env, stdio: "inherit" });
child.on("exit", code => process.exit(code ?? 1));
