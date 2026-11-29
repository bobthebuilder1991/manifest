// Real hook/controller/rendering, mocked Calendar GET only. Never calls Google.
import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const frontend=fileURLToPath(new URL("../manifest/",import.meta.url));
const outfile=fileURLToPath(new URL("./dist/semantic-hud-ui-test.mjs",import.meta.url));
const contents=`
import test from "node:test";import assert from "node:assert/strict";
import {parseHTML} from "linkedom";import {createElement as h,act} from "react";
import {useHudPresentation} from "./src/components/manifest/use-hud-presentation";
import {presentationExpired} from "../../lib/manifest-runtime/src/index.ts";
test("interactive private HUD uses typed events, explicit reads and no underlying actions",async t=>{
 const {window,document}=parseHTML("<html><body><div id='root'></div></body></html>");
 Object.assign(globalThis,{window,document,IS_REACT_ACT_ENVIRONMENT:true});
 Object.defineProperty(globalThis,"navigator",{configurable:true,value:{userAgent:"DOM semantic HUD QA"}});
 const {createRoot}=await import("react-dom/client");
 globalThis.qa={calls:[],fail:false,wait:false,finish:null,forwarded:0};
 const realInterval=globalThis.setInterval,realClear=globalThis.clearInterval,ownedTimers=new Set();
 globalThis.setInterval=(...args)=>{const timer=realInterval(...args);ownedTimers.add(timer);return timer;};
 globalThis.clearInterval=timer=>{ownedTimers.delete(timer);return realClear(timer);};
 let state;function Harness(){state=useHudPresentation("qa-app");return h("div",null,state.visual?h("div",{dangerouslySetInnerHTML:{__html:state.visual.svg}}):null);}
 const root=createRoot(document.getElementById("root"));
 const model={kind:"confirmation",title:"Meeting scheduled",source:"Google Calendar",verifiedSaved:true,timeZone:"America/New_York",
  events:[{id:"created",title:"Provider fixture result",start:"2026-11-30T15:00:00Z",end:"2026-11-30T15:15:00Z"}]};
 const gesture=async g=>act(async()=>{if(!state.gesture(g))qa.forwarded++;await Promise.resolve();});
 try{
  await act(async()=>root.render(h(Harness)));
  await t.test("nothing disclosed before opt-in; confirmation shows only returned event",async()=>{
   assert.equal(state.active,false);assert.equal(qa.calls.length,0);
   await act(async()=>state.show(model));assert.equal(state.active,true);
   assert.equal(state.view.presentation.kind,"confirmation");assert.equal(qa.calls.length,0);
   assert.match(state.visual.svg,/Saved to Calendar/);
  });
  await t.test("View agenda is explicit authorized GET; next provider page appends all events",async()=>{
   await gesture("click");assert.equal(qa.calls.length,1);assert.equal(qa.calls[0].id,"qa-app");
   assert.ok(qa.calls[0].params.timeMin);assert.equal(state.view.presentation.kind,"agenda");
   assert.equal(state.view.presentation.events.length,2);
   await gesture("down");await gesture("down");assert.equal(state.view.action,"loadMore");
   await gesture("click");assert.equal(qa.calls.length,2);assert.equal(qa.calls[1].params.pageToken,"next-fixture");
   assert.equal(state.view.presentation.events.length,3);assert.equal(state.view.event.id,"third");
   assert.equal(qa.forwarded,0);
  });
  await t.test("navigation extends idle timeout; absolute timeout and hide close without dispatch",async()=>{
   assert.equal(presentationExpired(1000,1000,60000),false);
   assert.equal(presentationExpired(1000,60000,110000),false);
   assert.equal(presentationExpired(1000,60000,121000),true);
   assert.equal(presentationExpired(1000,299999,301000),true);
   await act(async()=>state.show(model));await gesture("double");assert.equal(state.active,false);assert.equal(qa.forwarded,1);
   await act(async()=>state.show(model));
   Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});
   await act(async()=>document.dispatchEvent(new window.Event("visibilitychange")));assert.equal(state.active,false);
   Object.defineProperty(document,"visibilityState",{configurable:true,value:"visible"});
  });
  await t.test("permission denial has accessible native recovery; late response cannot reopen closed view",async()=>{
   qa.fail=true;await act(async()=>state.show(model));await gesture("click");
   assert.match(state.error,/Enable calendar.read/);assert.equal(state.view.presentation.title,"Calendar unavailable");
   await gesture("click");assert.match(state.view.text,/Recovery|Enable/);
   qa.fail=false;qa.wait=true;await act(async()=>state.show(model));await gesture("click");
   await act(async()=>state.close());await act(async()=>qa.finish());assert.equal(state.active,false);
   assert.equal(qa.forwarded,1);
  });
 }finally{
  await act(async()=>root.unmount());
  globalThis.setInterval=realInterval;globalThis.clearInterval=realClear;
  assert.equal(ownedTimers.size,0,"all foreground privacy timers were cleaned up");
  delete globalThis.qa;
 }
});
`;
const mock=`
export async function getAppCalendar(id,params,options){
 qa.calls.push({id,params});
 if(qa.fail)throw Error("Enable calendar.read for this app.");
 if(qa.wait)await new Promise(r=>qa.finish=r);
 return params.pageToken?{events:[{id:"third",summary:"Third fixture",start:"2026-11-30T17:00:00Z",end:"2026-11-30T17:15:00Z"}]}:
 {nextPageToken:"next-fixture",events:[{id:"first",summary:"First fixture",start:"2026-11-30T15:00:00Z",end:"2026-11-30T15:15:00Z"},
 {id:"second",summary:"Second fixture",start:"2026-11-30T16:00:00Z",end:"2026-11-30T16:15:00Z"}]};
}`;
await build({absWorkingDir:frontend,stdin:{contents,resolveDir:frontend,sourcefile:"semantic-ui.tsx",loader:"tsx"},
  outfile,bundle:true,platform:"node",format:"esm",jsx:"automatic",
  nodePaths:[fileURLToPath(new URL("./node_modules",import.meta.url))],
  plugins:[{name:"calendar-get-fixture",setup(b){
    b.onResolve({filter:/^@workspace\/api-client-react$/},()=>({path:"calendar",namespace:"fixture"}));
    b.onResolve({filter:/^@\/lib\/api$/},()=>({path:"errors",namespace:"fixture"}));
    b.onLoad({filter:/.*/,namespace:"fixture"},({path})=>({contents:path==="calendar"?mock:"export const errMsg=e=>e.message;",loader:"js"}));
  }}]});
const result=spawnSync(process.execPath,["--test","--test-force-exit",outfile],{stdio:"inherit",timeout:15000});
process.exit(result.status??1);
