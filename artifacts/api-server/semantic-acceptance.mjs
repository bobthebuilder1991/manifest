import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
if(process.env.RUN_LIVE_SEMANTIC_TESTS!=="1")throw new Error("Explicit live-provider opt-in required: RUN_LIVE_SEMANTIC_TESTS=1");
if(process.env.SEMANTIC_SUITE&&!["informal","thresholds"].includes(process.env.SEMANTIC_SUITE))
  throw new Error("Unknown live suite. Use informal or thresholds; no provider calls were started.");
const suite=process.env.SEMANTIC_SUITE==="thresholds"?"threshold":"semantic";
const root=fileURLToPath(new URL(".",import.meta.url)),out=root+"dist/"+suite+"-acceptance.mjs";
await build({absWorkingDir:root,entryPoints:["src/lib/"+suite+".acceptance.ts"],outfile:out,bundle:true,platform:"node",format:"esm",
  external:["pg-native","sharp","esbuild","pino","@replit/connectors-sdk"],
  banner:{js:'import {createRequire} from "node:module";globalThis.require=createRequire(import.meta.url);'}});
const result=spawnSync(process.execPath,[out],{cwd:root,env:process.env,stdio:"inherit"});
process.exitCode=result.status??1;
