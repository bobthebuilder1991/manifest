import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";
import sharp from "sharp";
import { standaloneHtml, standaloneMain } from "./src/lib/standalone-template.ts";

const require=createRequire(import.meta.url);
const apiRoot=fileURLToPath(new URL(".",import.meta.url));
const repoRoot=resolve(apiRoot,"../..");
const generated=join(repoRoot,"generated-artifacts","manifest-simulator");
await mkdir(generated,{recursive:true});
const work=await mkdtemp(join(generated,"smoke-"));
let displayProcess,simulator,server;
let logs="";
const useXvfb=process.argv.includes("--xvfb");
const software=process.argv.includes("--software");
const demo=process.argv.includes("--demo");
const buildOnly=process.argv.includes("--build-only");
const result={startedAt:new Date().toISOString(),mode:buildOnly?"build-only":demo?"demo":useXvfb?"xvfb":"desktop",software,build:false,automation:false,rendered:false,inputChanged:false,physicalHardware:"not_tested",evidence:work};
const request=(url,options={},timeout=15000)=>fetch(url,{...options,signal:AbortSignal.timeout(timeout)});

const fixture={
  schemaVersion:2,name:"Simulator smoke",description:"Generic counter and collection controls",category:"Utilities",permissions:[],
  collections:[{id:"players",label:"People",fields:[{key:"name",label:"Name",type:"text"},{key:"fouls",label:"Count",type:"number"}]}],
  rules:[{id:"count_warning",event:"record.updated",collectionId:"players",when:{field:"fouls",operator:"gte",value:5},effect:"warning",message:"Threshold reached"}],
  screens:[
    {id:"home",title:"Counter",blocks:[{id:"count",type:"counter",label:"Count",initial:0}]},
    {id:"people",title:"People",blocks:[
      {id:"people_list",type:"collectionList",label:"People",collectionId:"players"},
      {id:"people_form",type:"recordForm",label:"Add person",collectionId:"players"},
    ]},
  ],
};

async function freePort(){
  const probe=createServer();
  await new Promise(resolve=>probe.listen(0,"127.0.0.1",resolve));
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  return port;
}
async function waitForPing(url,child){
  for(let i=0;i<100;i++){
    if(child.exitCode!==null) throw new Error(`Simulator exited during startup (${child.exitCode}).`);
    try { const response=await request(url+"/api/ping",{},1000); if(response.ok) return; } catch {}
    await delay(250);
  }
  throw new Error("Official simulator automation endpoint did not become ready.");
}
try {
  const source=join(work,"src");
  const dist=join(work,"dist");
  await mkdir(source,{recursive:true});
  await mkdir(dist,{recursive:true});
  await writeFile(join(work,"definition.json"),JSON.stringify(fixture));
  await writeFile(join(work,"app.json"),JSON.stringify({package_id:"com.manifest.simulator.smoke",edition:"202601",name:"Simulator smoke",version:"1.0.0",min_sdk_version:"0.0.16",entrypoint:"index.html",permissions:[],supported_languages:["en"]}));
  await writeFile(join(source,"main.ts"),standaloneMain);
  await writeFile(join(source,"runtime.ts"),await readFile(join(repoRoot,"lib/manifest-runtime/src/index.ts"),"utf8"));
  await writeFile(join(source,"collection-query.ts"),await readFile(join(repoRoot,"lib/manifest-runtime/src/collection-query.ts"),"utf8"));
  await writeFile(join(source,"hud-menu.ts"),await readFile(join(repoRoot,"lib/manifest-runtime/src/hud-menu.ts"),"utf8"));
  await writeFile(join(source,"runtime-command.ts"),(await readFile(join(repoRoot,"lib/manifest-runtime/src/runtime-command.ts"),"utf8")).replaceAll('"./index.ts"','"./runtime.ts"'));
  await writeFile(join(source,"even-capture.ts"),await readFile(join(repoRoot,"lib/manifest-runtime/src/even-capture.ts"),"utf8"));
  await writeFile(join(source,"hud-trace.ts"),await readFile(join(repoRoot,"lib/manifest-runtime/src/hud-trace.ts"),"utf8"));
  await writeFile(join(source,"hud-interaction.ts"),(await readFile(join(repoRoot,"lib/manifest-runtime/src/hud-interaction.ts"),"utf8")).replaceAll('"./index.ts"','"./runtime.ts"'));
  await writeFile(join(work,"index.html"),standaloneHtml);
  await build({absWorkingDir:work,entryPoints:["src/main.ts"],bundle:true,format:"esm",platform:"browser",target:"es2022",outfile:"dist/main.js",nodePaths:[join(apiRoot,"node_modules"),join(repoRoot,"node_modules")]});
  await writeFile(join(dist,"index.html"),standaloneHtml);
  result.build=true;

  if(buildOnly)console.log("Current standalone demo and shared query dependency compiled. Rendering/input not tested.");
  else {
  const staticServer=createServer(async(req,res)=>{
    const path=(req.url??"/").split("?")[0];
    const file=path==="/"||path==="/index.html"?"index.html":path==="/main.js"?"main.js":null;
    if(!file){res.writeHead(404).end();return;}
    res.setHeader("Content-Type",file.endsWith(".js")?"text/javascript":"text/html");
    res.end(await readFile(join(dist,file)));
  });
  await new Promise(resolve=>staticServer.listen(0,"127.0.0.1",resolve));
  server=staticServer;
  const appPort=server.address().port;

   if(demo){
     console.log(`Demo built from current runtime: http://127.0.0.1:${appPort}\nRun: pnpm --filter @workspace/api-server exec evenhub-simulator http://127.0.0.1:${appPort} --automation-port 9898 --no-glow\nEvidence directory: ${work}`);
     await new Promise(resolve=>{process.once("SIGINT",resolve);process.once("SIGTERM",resolve);});
   } else {
   let display=process.env.DISPLAY;
   if(useXvfb){
   const xvfbPath=spawnSync("which",["Xvfb"],{encoding:"utf8"}).stdout.trim();
  if(!xvfbPath) throw new Error("Xvfb is required for the headless official simulator smoke test.");
  const displayNumber=100+(process.pid%100);
   display=":"+displayNumber;
  displayProcess=spawn(xvfbPath,[display,"-screen","0","1280x900x24","+extension","GLX","+render","-nolisten","tcp"],{stdio:"ignore"});
  await delay(350);
  if(displayProcess.exitCode!==null) throw new Error("Xvfb failed to start for simulator automation.");
   }
   if(process.platform==="linux"&&!display&&!process.env.WAYLAND_DISPLAY)throw new Error("No graphical session. Run on a graphical desktop or explicitly request --xvfb; ping alone is not a rendering pass.");

  const automationPort=await freePort();
  const simulatorEntry=require.resolve("@evenrealities/evenhub-simulator/bin/index.js");
  const simulatorRequire=createRequire(simulatorEntry);
   const executable=process.platform==="win32"?"evenhub-simulator.exe":"evenhub-simulator";
   const simulatorPath=simulatorRequire.resolve(`@evenrealities/sim-${process.platform}-${process.arch}/bin/${executable}`);
  simulator=spawn(simulatorPath,[`http://127.0.0.1:${appPort}`,"--automation-port",String(automationPort),"--no-glow"],{
     env:{...process.env,...(display?{DISPLAY:display}:{}),...(useXvfb?{GDK_BACKEND:"x11"}:{}),...(software?{LIBGL_ALWAYS_SOFTWARE:"1",WEBKIT_DISABLE_DMABUF_RENDERER:"1"}:{})},stdio:["ignore","pipe","pipe"],
  });
   simulator.on("error",error=>logs+=String(error));
  simulator.stdout.on("data",chunk=>logs+=chunk.toString());
  simulator.stderr.on("data",chunk=>logs+=chunk.toString());
  const automation=`http://127.0.0.1:${automationPort}`;
  await waitForPing(automation,simulator);
   result.automation=true;
  await delay(4500); // Official simulator docs require time for SDK initialization and event capture.
   const startup=await request(automation+"/api/console");
  assert.equal(startup.ok,true,"Simulator console endpoint should be available");
  const initial=await startup.json();
  console.log("Simulator startup console:",JSON.stringify(initial.entries??[]));
   await writeFile(join(work,"startup-console.json"),JSON.stringify(initial,null,2));
   const webviewResponse=await request(automation+"/api/screenshot/webview");
  const webview=Buffer.from(await webviewResponse.arrayBuffer());
   if(!webviewResponse.ok||webview.length<8||!webview.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
     throw new Error(`Automation API started but WebView screenshot failed (HTTP ${webviewResponse.status}: ${webview.toString("utf8").slice(0,1000)}). No render/input pass is claimed; inspect simulator.log for the environment blocker.`);
   await sharp(webview).metadata();
   await writeFile(join(work,"webview.png"),webview);
  assert.equal((initial.entries??[]).filter(entry=>["exception","unhandledrejection"].includes(entry.type)).length,0,JSON.stringify(initial.entries));
   async function framebuffer(name){
     const response=await request(automation+"/api/screenshot/glasses");
     assert.equal(response.ok,true,"Glasses screenshot HTTP status");
     const png=Buffer.from(await response.arrayBuffer());
     const {data,info}=await sharp(png).raw().toBuffer({resolveWithObject:true});
     assert.deepEqual([info.width,info.height,info.channels],[576,288,4],"Expected actual RGBA glasses framebuffer");
     let lit=0;for(let i=3;i<data.length;i+=4)if(data[i]>0)lit++;
     assert.ok(lit>100,"Framebuffer must contain lit pixels, not just a valid blank PNG");
     await writeFile(join(work,name+".png"),png);
     result[name]={litPixels:lit,sha256:createHash("sha256").update(data).digest("hex")};
     return data;
   }
   const beforeRaw=await framebuffer("before");
   result.rendered=true;
   const input=await request(automation+"/api/input",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"click"})});
  assert.equal(input.ok,true,`Simulator should accept a click: ${await input.text()}`);
  await delay(800);
   const afterRaw=await framebuffer("after");
  assert.notEqual(createHash("sha256").update(beforeRaw).digest("hex"),createHash("sha256").update(afterRaw).digest("hex"),"A simulator click should change the counter on the rendered G2 framebuffer");
   result.inputChanged=true;
   const final=await (await request(automation+"/api/console")).json();
   await writeFile(join(work,"final-console.json"),JSON.stringify(final,null,2));
  assert.equal((final.entries??[]).filter(entry=>["exception","unhandledrejection"].includes(entry.type)).length,0,JSON.stringify(final.entries));
  console.log("Official Even simulator 0.9.5: app booted, touch click changed the 576x288 framebuffer, no uncaught app errors.");
  console.log("This is simulator automation only; it does not verify hardware timing, permissions, lifecycle or beta/private builds.");
   }
   }
} catch(error) {
   result.error=String(error);
  console.error(error);
  if(simulator) console.error("Simulator output:",logs);
  process.exitCode=1;
} finally {
   async function stop(child,timeout){
     if(!child||child.exitCode!==null||child.signalCode!==null)return;
     child.kill("SIGTERM");
     await Promise.race([new Promise(resolve=>child.once("exit",resolve)),delay(timeout)]);
     if(child.exitCode===null&&child.signalCode===null)child.kill("SIGKILL");
   }
   await stop(simulator,2000);
   await stop(displayProcess,1000);
  if(server) await new Promise(resolve=>server.close(resolve));
   await writeFile(join(work,"simulator.log"),logs);
   await writeFile(join(work,"result.json"),JSON.stringify(result,null,2));
   await writeFile(join(generated,"latest-result.json"),JSON.stringify(result,null,2));
   console.log(`Evidence retained: ${work}`);
}
