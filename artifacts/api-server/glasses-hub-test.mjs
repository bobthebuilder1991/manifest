// Actual hosted orchestration controller with deterministic service fixtures.
// No LLM, Google writes, microphone hardware or owner records are used.
import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const directory=fileURLToPath(new URL(".",import.meta.url)),outfile=fileURLToPath(new URL("./dist/glasses-hub-test.mjs",import.meta.url));
const contents=`
import test from "node:test";import assert from "node:assert/strict";
import {createGlassesHub} from "../manifest/src/lib/glasses-hub-controller";
import {AppSpecSchema,initializeRecords} from "../../lib/manifest-runtime/src/index.ts";
const spec=AppSpecSchema.parse({schemaVersion:1,name:"Unfamiliar field tool",description:"A novel observation counter",category:"Utilities",permissions:[],
 screens:[{id:"observe",title:"Observe",blocks:[{id:"samples",type:"counter",label:"Samples",initial:0}]},{id:"summary",title:"Summary",blocks:[{id:"note",type:"text",label:"Notes",text:"Field notes"}]}]});
function fixture(calendarRead=undefined){
 const app={id:"fixture-private",name:spec.name,spec,records:initializeRecords(spec),permissions:[],conversation:[],version:1};
 const apps=new Map(),calls=[];let decision={kind:"create",message:"Build privately",prompt:"A novel observation counter"},tick=1000,composeResult=null,routeResolve=null,composeWait=null;
 const services={
  calendarRead,
  changed(){},listen(){calls.push(["listen"]);},exit:async()=>{calls.push(["exit"]);},
  list:async()=>[...apps.values()],get:async id=>{if(!apps.has(id))throw Error("not owner accessible");return structuredClone(apps.get(id));},
  route:async(command,active,pending,messages)=>{calls.push(["route",command,active,pending,messages]);if(routeResolve)return await new Promise(r=>{routeResolve=r;});return decision;},
  compose:async input=>{calls.push(["compose",input]);if(composeWait)await composeWait;if(composeResult)return composeResult;apps.set(app.id,structuredClone(app));return {kind:input.appId?"edited":"created",message:"Validated and privately saved.",app:structuredClone(app)};},
  validate:async()=>({valid:true,errors:[],warnings:[]}),prepare:async()=>{calls.push(["export"]);return {sourceUrl:"fixture",ehpkUrl:"fixture"};},
  action:async(id,input)=>{calls.push(["action",input]);const a=apps.get(id);a.records.samples=(a.records.samples??0)+1;return structuredClone(a.records);},
  plan:async()=>({status:"ready",message:"Review the operation",requiresConfirmation:true,confirmationReasons:["Explicit approval"],planToken:"fixture-one-use",steps:[{kind:"action",label:"Add two samples",action:{blockId:"samples",action:"increment"}}],finalScreenId:"observe",navigateToHub:false}),
  execute:async(id,token,confirmed)=>{calls.push(["execute",confirmed,token]);if(confirmed){const a=apps.get(id);a.records.samples=2;}return {app:structuredClone(apps.get(id)),finalScreenId:"observe",navigateToHub:false,querySummaries:["There are 2 samples."],duplicate:false};},now:()=>tick,
 };
 const hub=createGlassesHub(services);
 return {hub,services,app,apps,calls,setDecision:x=>{decision=x;},setCompose:x=>{composeResult=x;},setWait:x=>{composeWait=x;},advance:n=>{tick+=n;}};
}
async function review(hub){while(hub.state.choices.some(c=>c.id==="next-review"))await hub.choose("next-review");}
async function create(f){await f.hub.submit("Could ya make me a field counter?");await review(f.hub);await f.hub.choose("confirm");}
test("glasses-first create reviews before save, validates privately and launches without companion navigation",async()=>{
 const f=fixture();await f.hub.submit("Could ya make me a field counter?");
 assert.equal(f.calls.filter(c=>c[0]==="compose").length,0);assert.equal(f.hub.state.mode,"review");
 await review(f.hub);await f.hub.choose("confirm");
 assert.equal(f.apps.size,1);assert.match(f.hub.frame().text,/Saved privately/);assert.equal(f.calls.filter(c=>c[0]==="compose").length,1);
 await f.hub.choose("resume");assert.equal(f.hub.state.mode,"app");assert.match(f.hub.frame().text,/Samples/);
 await f.hub.controller.gesture("click");assert.equal(f.hub.state.active.records.samples,1);
 await f.hub.choose("screens");await f.hub.choose("screen:summary");assert.equal(f.hub.controller.view().screenId,"summary");
 await f.hub.choose("home");assert.equal(f.hub.state.mode,"home");
});
test("confirmation is locally consumed before async save; rapid double authorization cannot duplicate",async()=>{
 const f=fixture();await f.hub.submit("Make a private counter");await review(f.hub);
 let finish;f.setWait(new Promise(r=>{finish=r;}));const first=f.hub.choose("confirm");await Promise.resolve();
 await f.hub.choose("confirm");finish();await first;
 assert.equal(f.calls.filter(c=>c[0]==="compose").length,1);assert.equal(f.apps.size,1);
 await f.hub.choose("confirm");assert.equal(f.calls.filter(c=>c[0]==="compose").length,1);
});
test("clarification preserves original informal request and question for the next answer",async()=>{
 const f=fixture();f.setCompose({kind:"clarification",message:"What should be counted?",questions:["Which measurement?"]});
 await create(f);f.setDecision({kind:"create",message:"Continue",prompt:"Count environmental observations"});
 await f.hub.submit("umm observations, yknow, the stuff I see");
 const last=f.calls.filter(c=>c[0]==="route").at(-1);
 assert.ok(last[4].some(m=>m.role==="assistant"&&m.content.includes("Which measurement")));
 assert.ok(last[4].some(m=>m.role==="user"&&m.content.includes("counter")));
});
test("multi-page review blocks blind voice approval, cancellation never composes",async()=>{
 const f=fixture();f.setDecision({kind:"create",message:"Build",prompt:"A private tool. ".repeat(80)});
 await f.hub.submit("Build it");f.setDecision({kind:"confirm",message:"Yes"});
 await f.hub.submit("Yep, go ahead and do that");assert.equal(f.calls.filter(c=>c[0]==="compose").length,0);
 assert.match(f.hub.state.error,/every review page/);
 await f.hub.choose("cancel");assert.equal(f.apps.size,0);
});
test("operation requires exact one-use review and voice confirmation, with actual result records",async()=>{
 const f=fixture();await create(f);await f.hub.choose("resume");
 f.setDecision({kind:"operate",message:"Operate",appId:f.app.id,prompt:"Add a couple samples and tell me the total"});
 await f.hub.submit("Add a couple samples and tell me the total");
 assert.equal(f.calls.filter(c=>c[0]==="execute").length,0);await review(f.hub);
 f.setDecision({kind:"confirm",message:"Explicitly confirmed"});await f.hub.submit("Yes, run that reviewed operation");
 assert.equal(f.calls.filter(c=>c[0]==="execute"&&c[1]).length,1);assert.equal(f.hub.state.active.records.samples,2);
 assert.match(f.hub.state.lines.join(" "),/2 samples/);
});
test("Calendar result remains opt-in and privacy timeout clears it without underlying mutation",async()=>{
 const f=fixture();await create(f);await f.hub.choose("resume");
 f.services.execute=async()=>({app:structuredClone(f.apps.get(f.app.id)),finalScreenId:"observe",navigateToHub:false,querySummaries:["PRIVATE TITLE"],
 calendarPresentation:{kind:"eventCreated",verifiedSaved:true,timeZone:"UTC",events:[{id:"synthetic-event",summary:"PRIVATE TITLE",start:"2026-12-01T10:00:00Z",end:"2026-12-01T10:15:00Z"}]}});
 f.setDecision({kind:"operate",message:"Calendar",appId:f.app.id,prompt:"An authorized Calendar action"});
 await f.hub.submit("An authorized Calendar action");await review(f.hub);await f.hub.choose("confirm");
 assert.doesNotMatch(f.hub.frame().text,/PRIVATE TITLE/);
 await f.hub.choose("calendar");assert.match(f.hub.frame().text,/PRIVATE TITLE/);
 f.advance(60001);assert.doesNotMatch(f.hub.frame().text,/PRIVATE TITLE/);
 assert.equal(f.hub.state.active.records.samples,0);
});
test("privacy clear during a pending save cannot reopen its HUD or re-run it",async()=>{
 const f=fixture();await f.hub.submit("Create privately");await review(f.hub);
 let finish;f.setWait(new Promise(r=>{finish=r;}));const saving=f.hub.choose("confirm");await Promise.resolve();await Promise.resolve();
 f.hub.clear();finish();await saving;assert.equal(f.hub.state.mode,"home");
 assert.equal(f.calls.filter(c=>c[0]==="compose").length,1);
});
test("package preparation is explicit, private and never invokes public submission",async()=>{
 const f=fixture();await create(f);await f.hub.choose("prepare");assert.equal(f.calls.filter(c=>c[0]==="export").length,0);
 await f.hub.choose("build-package");assert.equal(f.calls.filter(c=>c[0]==="export").length,1);assert.match(f.hub.frame().text,/Not submitted/);
});
test("recording and transcription HUD describe actual lifecycle and never dispatch app clicks",async()=>{
 const f=fixture();await create(f);await f.hub.choose("resume");f.hub.setPhase("recording");
 assert.match(f.hub.frame().text,/LISTENING/);assert.match(f.hub.frame().text,/Click: stop/);
 f.hub.gesture("click");assert.equal(f.calls.filter(c=>c[0]==="action").length,0);
 f.hub.setPhase("transcribing");assert.match(f.hub.frame().text,/Stopping mic/);
});
test("long Calendar write review exposes title, exact interval, timezone and calendar before one-use authorization",async()=>{
 const f=fixture();await create(f);
 f.services.plan=async()=>({status:"ready",message:"Review exact Calendar write",requiresConfirmation:true,confirmationReasons:["External write"],planToken:"fixture-calendar",
 steps:[{kind:"calendarCreate",label:"Create the reviewed event",summary:"A detailed and fully accessible synthetic event title",startLocal:"2026-12-01T10:00:00",endLocal:"2026-12-01T10:15:00",timeZone:"America/New_York"}],finalScreenId:"observe",navigateToHub:false});
 f.setDecision({kind:"operate",message:"Schedule",appId:f.app.id,prompt:"A reviewed synthetic meeting"});
 await f.hub.submit("A reviewed synthetic meeting");let reviewText=f.hub.frame().text;
 while(f.hub.state.choices.some(c=>c.id==="next-review")){await f.hub.choose("next-review");reviewText+="\\n"+f.hub.frame().text;}
 assert.match(reviewText,/synthetic event title/);assert.match(reviewText,/10:00:00/);assert.match(reviewText,/10:15:00/);
 assert.match(reviewText,/America\\/New_York/);assert.match(reviewText,/primary Google Calendar/);
 assert.equal(f.calls.filter(c=>c[0]==="execute").length,0);await f.hub.choose("confirm");
 assert.equal(f.calls.filter(c=>c[0]==="execute"&&c[1]).length,1);
});
test("host double-click remains one exit action and waits for an accepted manual write",async()=>{
 const f=fixture();await create(f);await f.hub.choose("resume");
 let finish;f.services.action=async()=>{f.calls.push(["write-start"]);await new Promise(r=>{finish=r;});f.calls.push(["write-finished"]);return f.app.records;};
 f.hub.gesture("click");while(!finish)await new Promise(r=>setTimeout(r,0));
 f.hub.gesture("double");assert.equal(f.calls.filter(c=>c[0]==="exit").length,0);
 finish();await f.hub.controller.settled();
 assert.ok(f.calls.findIndex(c=>c[0]==="exit")>f.calls.findIndex(c=>c[0]==="write-finished"));
 assert.equal(f.calls.filter(c=>c[0]==="write-start").length,1);
});
test("authorized legacy contacts app exposes a persistent Calendar and reads on selection without AI",async()=>{
 let reads=0,owner="";
 const f=fixture(async(id,range)=>{reads++;owner=id;assert.ok(range.timeMax>range.timeMin);return{events:[
  {id:"meeting",summary:"A real-shape fixture meeting with a very long title ".repeat(6),start:"2026-11-30T15:00:00Z",end:"2026-11-30T15:15:00Z"},
 ]};});
 f.app.permissions=["calendar.read"];
 f.app.spec=AppSpecSchema.parse({...spec,screens:["contacts","follow_ups","overdue"].map(id=>({
  id,title:id,blocks:[{id:id+"_info",type:"text",label:"Info",text:"Saved contact view"}]}))});
 f.apps.set(f.app.id,structuredClone(f.app));const before=JSON.stringify(f.apps.get(f.app.id));
 await f.hub.choose("app:"+f.app.id);await f.hub.choose("screens");
 assert.equal(reads,0);assert.equal(f.hub.state.choices.length,5);
 const target=f.hub.state.choices.find(c=>c.label==="Calendar");assert.ok(target);
 await f.hub.choose(target.id);await new Promise(r=>setTimeout(r,0));
 assert.equal(reads,1);assert.equal(owner,f.app.id);assert.match(f.hub.frame().text,/fixture meeting/);
 f.hub.gesture("click");assert.match(f.hub.frame().text,/DETAILS/);
 f.hub.gesture("down");assert.match(f.hub.frame().text,/DETAILS 2/);
 f.hub.gesture("double");assert.equal(f.hub.controller.view().screenId,"contacts");
 assert.equal(f.calls.filter(c=>["action","route","plan","execute","exit"].includes(c[0])).length,0);
 await f.hub.choose(target.id);await new Promise(r=>setTimeout(r,0));assert.equal(reads,2);
 assert.equal(JSON.stringify(f.apps.get(f.app.id)),before,"no saved app or records migration/write");
 f.hub.clear();assert.doesNotMatch(f.hub.frame().text,/fixture meeting/);
});
test("ungranted apps never expose a connected Calendar destination or call its service",async()=>{
 let reads=0;const f=fixture(async()=>{reads++;throw Error("must not read");});
 f.apps.set(f.app.id,structuredClone(f.app));await f.hub.choose("app:"+f.app.id);await f.hub.choose("screens");
 assert.equal(f.hub.state.choices.some(c=>c.label==="Calendar"),false);
 await f.hub.choose("screen:manifest_connected_calendar");assert.equal(reads,0);
});
`;
await build({absWorkingDir:directory,stdin:{contents,resolveDir:directory,sourcefile:"glasses-hub-test.ts"},outfile,platform:"node",format:"esm",bundle:true});
const result=spawnSync(process.execPath,["--test",outfile],{stdio:"inherit",timeout:30000});process.exit(result.status??1);
