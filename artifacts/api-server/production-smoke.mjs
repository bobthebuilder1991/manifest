// Read-only, non-public smoke check of the built production entrypoint.
// Requires the same environment as the API workflow; never prints its values.
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root=resolve(fileURLToPath(new URL(".",import.meta.url)),"../..");
const output=join(root,"generated-artifacts/release-verification");
await mkdir(output,{recursive:true});
const probe=createServer();
await new Promise(resolve=>probe.listen(0,"127.0.0.1",resolve));
const port=probe.address().port;
await new Promise(resolve=>probe.close(resolve));
const result={generatedAt:new Date().toISOString(),command:"NODE_ENV=production PORT=<free-port> node --enable-source-maps artifacts/api-server/dist/index.mjs",publicDeployment:false,checks:[]};
let logs="";
const child=spawn(process.execPath,["--enable-source-maps","artifacts/api-server/dist/index.mjs"],{cwd:root,env:{...process.env,NODE_ENV:"production",PORT:String(port)},stdio:["ignore","pipe","pipe"]});
child.stdout.on("data",chunk=>logs+=chunk);
child.stderr.on("data",chunk=>logs+=chunk);
child.on("error",error=>logs+=String(error));
try {
  let ready=false;
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){
    if(child.exitCode!==null)throw new Error(`Production entrypoint exited: ${child.exitCode}`);
    try{const response=await fetch(`http://127.0.0.1:${port}/api/healthz`,{signal:AbortSignal.timeout(1000)});if(response.ok){ready=true;break;}}catch{}
    await delay(250);
  }
  assert.ok(ready,"Production health check must become ready within 15 seconds");
  // Dedicated loopback process, not the managed development service or public proxy.
  for(const [path,expected] of [["/api/healthz",200],["/api/readyz",200],["/api/manifest/status",401],["/api/manifest/apps",401]]){
    const response=await fetch(`http://127.0.0.1:${port}${path}`,{signal:AbortSignal.timeout(5000)});
    result.checks.push({path,expected,status:response.status});
    assert.equal(response.status,expected,path);
  }
  const html=await readFile(join(root,"artifacts/manifest/dist/public/index.html"),"utf8");
  const assets=[...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match=>match[1]);
  assert.ok(assets.length>0,"Production HTML must reference built assets");
  result.frontendAssets=await Promise.all(assets.map(async path=>({path,bytes:(await stat(join(root,"artifacts/manifest/dist/public",path))).size})));
  result.passed=true;
} catch(error){
  result.passed=false;result.error=String(error);process.exitCode=1;
} finally {
  child.kill("SIGTERM");
  await Promise.race([new Promise(resolve=>child.once("exit",resolve)),delay(2000)]);
  if(child.exitCode===null&&child.signalCode===null)child.kill("SIGKILL");
  await writeFile(join(output,"production-smoke.json"),JSON.stringify(result,null,2));
  await writeFile(join(output,"production-smoke.log"),logs);
  console.log(JSON.stringify(result,null,2));
}
