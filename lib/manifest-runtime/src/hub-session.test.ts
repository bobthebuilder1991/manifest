import test from "node:test";
import assert from "node:assert/strict";
import {groundedHubIntent,createHubGate} from "./hub-session.ts";
const apps=[{id:"a"},{id:"b"}];
test("Hub decisions stay within owner library and validated supported capabilities",()=>{
  assert.equal(groundedHubIntent({kind:"operate",message:"Use it",prompt:"Add a few observations"},apps,"a").appId,"a");
  assert.throws(()=>groundedHubIntent({kind:"launch",message:"Open",appId:"someone-elses"},apps));
  assert.throws(()=>groundedHubIntent({kind:"publish",message:"Make public"},apps));
  assert.throws(()=>groundedHubIntent({kind:"create",message:"Build",prompt:"A tracker",code:"run()"},apps));
  assert.equal(groundedHubIntent({kind:"launch",message:"Open"},apps).kind,"clarification");
  assert.throws(()=>groundedHubIntent({kind:"operate",message:"Run",appId:"a"},apps));
});
test("voice confirmation requires a pending review and never creates an action itself",()=>{
  assert.equal(groundedHubIntent({kind:"confirm",message:"Yes"},apps,"a",false).kind,"clarification");
  assert.equal(groundedHubIntent({kind:"confirm",message:"Explicitly authorized"},apps,"a",true).kind,"confirm");
});
test("Hub gate locks before awaits, rejects overlapping requests and invalidates stale results",async()=>{
  const gate=createHubGate();let finish!:()=>void,wasCurrent=true;
  const running=gate.run(async current=>{await new Promise<void>(r=>{finish=r;});wasCurrent=current();});
  assert.equal(gate.busy(),true);await assert.rejects(gate.run(async()=>{}),/wait/);
  gate.invalidate();finish();await running;assert.equal(wasCurrent,false);assert.equal(gate.busy(),false);
  assert.equal(await gate.run(async()=>42),42);
});
