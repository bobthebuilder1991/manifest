import { build } from "esbuild";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const directory=fileURLToPath(new URL(".",import.meta.url));
const outfile=fileURLToPath(new URL("./dist/hud-verification.mjs",import.meta.url));
await build({absWorkingDir:directory,entryPoints:["src/lib/hud-export.integration.test.ts"],outfile,
  platform:"node",format:"esm",bundle:true,external:["pino","linkedom","sharp","esbuild","pg-native","@replit/connectors-sdk"],
  banner:{js:'import {createRequire as bannerRequire} from "node:module";globalThis.require=bannerRequire(import.meta.url);'}});
const child=spawn(process.execPath,["--test",outfile],{cwd:directory,env:process.env,stdio:"inherit"});
child.on("exit",code=>process.exit(code??1));
