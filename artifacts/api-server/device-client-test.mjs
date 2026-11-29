import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const directory = fileURLToPath(new URL(".", import.meta.url));
const outfile = fileURLToPath(new URL("./dist/device-client-verification.mjs", import.meta.url));
const contents = `
import test from "node:test";import assert from "node:assert/strict";
import {manifestRequest,setDeviceTransport,customFetch} from "../../lib/api-client-react/src/custom-fetch";
import {pairingFrame} from "../manifest/src/native-hub/pairing-frame";
test("native transport scopes credentials to its API, omits cookies and clears credentials in memory",async()=>{
 const original=globalThis.fetch,requests=[];const token="mh_"+"x".repeat(43);
 globalThis.fetch=async(url,init)=>{requests.push({url:String(url),init});return Response.json({ok:true});};
 try{
  setDeviceTransport({origin:"https://service.example",token,onExpired:()=>{}});
  await customFetch("/api/manifest/apps",{credentials:"include",headers:{Authorization:"Bearer companion",Cookie:"companion=cookie"}});
  assert.equal(requests[0].url,"https://service.example/api/device/runtime/apps");
  assert.equal(requests[0].init.credentials,"omit");
  const headers=new Headers(requests[0].init.headers);
  assert.equal(headers.has("authorization"),false);assert.equal(headers.has("cookie"),false);
  assert.equal(headers.get("X-Manifest-Device-Token")===token,true);
  await assert.rejects(manifestRequest("https://different.example/steal"),/companion/);
  await assert.rejects(manifestRequest("//different.example/steal"),/companion/);
  setDeviceTransport(null);await manifestRequest("/api/manifest/apps");
  assert.equal(new Headers(requests[1].init.headers).has("X-Manifest-Device-Token"),false);
  assert.throws(()=>setDeviceTransport({origin:"http://insecure.example",token,onExpired:()=>{}}),/HTTPS/);
 }finally{setDeviceTransport(null);globalThis.fetch=original;}
});
test("native raw microphone upload uses the same scoped transport without changing multipart audio",async()=>{
 const original=globalThis.fetch;let captured;
 globalThis.fetch=async(url,init)=>{captured={url,init};return Response.json({text:"fixture only"});};
 try{
  setDeviceTransport({origin:"https://service.example",token:"mh_"+"y".repeat(43),onExpired:()=>{}});
  const audio=new Blob([new Uint8Array(1600)],{type:"audio/wav"}),form=new FormData();
  form.append("audio",audio,"glasses.wav");form.append("source","even-glasses");form.append("consent","fixture");
  await manifestRequest("/api/manifest/transcribe",{method:"POST",body:form,credentials:"include"});
  assert.equal(captured.url,"https://service.example/api/device/runtime/transcribe");
  assert.equal(captured.init.body,form);assert.equal(form.get("audio").size,1600);
  assert.equal(new Headers(captured.init.headers).has("content-type"),false);
  assert.equal(captured.init.credentials,"omit");
 }finally{setDeviceTransport(null);globalThis.fetch=original;}
});
test("a stale unauthorized response cannot invalidate a newer paired session",async()=>{
 const original=globalThis.fetch;let finish,expired=0;
 globalThis.fetch=()=>new Promise(r=>{finish=r;});
 try{
  setDeviceTransport({origin:"https://service.example",token:"mh_"+"a".repeat(43),onExpired:()=>expired++});
  const pending=manifestRequest("/api/device/session");
  setDeviceTransport({origin:"https://service.example",token:"mh_"+"b".repeat(43),onExpired:()=>expired++});
  finish(Response.json({error:"old"},{status:401}));await pending;assert.equal(expired,0);
  globalThis.fetch=async()=>Response.json({error:"revoked"},{status:401});
  await manifestRequest("/api/device/session");assert.equal(expired,1);
 }finally{setDeviceTransport(null);globalThis.fetch=original;}
});
test("pairing HUD is bounded and displays a public code only with no credential fields",()=>{
 const frame=pairingFrame("https://service.example","ABCD2345");
 assert.match(frame.svg,/width="576" height="288"/);assert.match(frame.svg,/ABCD2345/);
 assert.match(frame.text,/No microphone is listening/);
 assert.match(pairingFrame("https://service.example","",true).text,/retry/);
 assert.doesNotMatch(frame.svg,/deviceSecret|token|foreignObject/);
});
`;
await build({ absWorkingDir: directory, stdin: { contents, resolveDir: directory, sourcefile: "device-client-test.ts" },
  outfile, platform: "node", format: "esm", bundle: true });
const result = spawnSync(process.execPath, ["--test", outfile], { stdio: "inherit", timeout: 30_000 });
process.exit(result.status ?? 1);
