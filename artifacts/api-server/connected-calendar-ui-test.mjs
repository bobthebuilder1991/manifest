// Real Studio runtime/hooks and shared agenda. Only Calendar GET / native transport
// / optional voice panel are replaced; no user data or Google writes.
import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const frontend=fileURLToPath(new URL("../manifest/",import.meta.url));
const outfile=fileURLToPath(new URL("./dist/connected-calendar-ui-test.mjs",import.meta.url));
const contents=`
import test from "node:test";import assert from "node:assert/strict";
import {parseHTML} from "linkedom";import {createElement as h,act} from "react";
import {RuntimePlayer} from "./src/components/manifest/runtime-player";
test("Studio legacy app offers persistent authorized Calendar without a voice command",async t=>{
 const {window,document}=parseHTML("<html><body><div id='root'></div></body></html>");
 Object.assign(globalThis,{window,document,CustomEvent:window.CustomEvent,IS_REACT_ACT_ENVIRONMENT:true});
 Object.defineProperty(globalThis,"navigator",{configurable:true,value:{userAgent:"Connected Calendar DOM fixture"}});
 const {createRoot}=await import("react-dom/client");
 globalThis.qa={reads:[],fail:false,writes:0};
 const root=createRoot(document.getElementById("root"));
 const realInterval=globalThis.setInterval,realClear=globalThis.clearInterval,ownedTimers=new Set();
 globalThis.setInterval=(...args)=>{const timer=realInterval(...args);ownedTimers.add(timer);return timer;};
 globalThis.clearInterval=timer=>{ownedTimers.delete(timer);return realClear(timer);};
 const displayed=()=>document.body.textContent+" "+[...document.querySelectorAll("img")].map(img=>img.alt+" "+decodeURIComponent(img.src.split(",")[1]??"")).join(" ");
 const spec={schemaVersion:1,name:"Legacy contacts fixture",description:"Contacts and follow-ups",category:"Utilities",permissions:[],
  screens:["contacts","follow_ups","overdue"].map(id=>({id,title:id,blocks:[{id:id+"_info",type:"text",label:"Info",text:"Existing saved view"}]}))};
 const records={private_note:"unchanged"};const before=JSON.stringify({spec,records});
 const render=async permissions=>act(async()=>root.render(h(RuntimePlayer,{spec,records,permissions,appId:"owner-app",allowHardware:false,
  modeTone:"server",modeLabel:"Account",modeDetail:"Fixture",onAction(){qa.writes++;}})));
 const click=async selector=>act(async()=>{const el=document.querySelector(selector);assert.ok(el,selector);el.click();await Promise.resolve();});
 try{
  await render([]);
  await t.test("no grant exposes no Calendar and performs no read",async()=>{
   assert.equal(document.querySelector('[data-testid="button-screen-manifest_connected_calendar"]'),null);
   assert.equal(qa.reads.length,0);
  });
  await t.test("existing grant exposes a normal screen and selection fetches once",async()=>{
   await render(["calendar.read"]);assert.equal(qa.reads.length,0);
   await click('[data-testid="button-screen-manifest_connected_calendar"]');
   assert.equal(qa.reads.length,1);assert.equal(qa.reads[0].id,"owner-app");
   assert.ok(document.querySelector('[data-testid="connected-calendar-controls"]'));
   assert.match(displayed(),/Fixture agenda meeting/);
   const open=[...document.querySelectorAll('[data-testid="connected-calendar-controls"] button')].find(b=>b.textContent==="Open details");
   await act(async()=>open.click());assert.match(displayed(),/DETAILS/);
  });
  await t.test("saved-write notification refreshes only the matching active app; errors clear old events",async()=>{
   await act(async()=>window.dispatchEvent(new window.CustomEvent("manifest:calendar-updated",{detail:{appId:"different-owner-app"}})));
   assert.equal(qa.reads.length,1);
   qa.fail=true;
   await act(async()=>window.dispatchEvent(new window.CustomEvent("manifest:calendar-updated",{detail:{appId:"owner-app"}})));
   assert.equal(qa.reads.length,2);assert.match(document.body.textContent,/Reconnect your Google account/);
   assert.doesNotMatch(displayed(),/Fixture agenda meeting/);
  });
  await t.test("reentry reads again and permission removal clears the connected destination",async()=>{
   qa.fail=false;await click('[data-testid="button-screen-contacts"]');
   await click('[data-testid="button-screen-manifest_connected_calendar"]');assert.equal(qa.reads.length,3);
   await render([]);assert.equal(document.querySelector('[data-testid="connected-calendar-controls"]'),null);
   assert.doesNotMatch(displayed(),/Fixture agenda meeting/);
   assert.equal(qa.writes,0);assert.equal(JSON.stringify({spec,records}),before);
  });
 }finally{
  await act(async()=>root.unmount());delete globalThis.qa;
  globalThis.setInterval=realInterval;globalThis.clearInterval=realClear;
  assert.equal(ownedTimers.size,0,"foreground timers must be cleaned up");
 }
});
`;
const fixtures={
  calendar:`export async function getAppCalendar(id,range){qa.reads.push({id,range});if(qa.fail)throw Error("Reconnect your Google account");return {events:[{id:"meeting",summary:"Fixture agenda meeting",start:"2026-11-30T15:00:00Z",end:"2026-11-30T15:15:00Z"}]};}`,
  bridge:`export const bridgeAvailable=false;export async function connectWithTimeout(){throw Error("Not a native test");}`,
  command:`export function RuntimeCommandPanel(){return null;}`,
  errors:`export const errMsg=e=>e.message;`,
};
await build({absWorkingDir:frontend,stdin:{contents,resolveDir:frontend,sourcefile:"connected-calendar-ui.tsx",loader:"tsx"},
 outfile,bundle:true,platform:"node",format:"esm",jsx:"automatic",
 nodePaths:[fileURLToPath(new URL("./node_modules",import.meta.url))],
 plugins:[{name:"connected-calendar-fixtures",setup(b){
  b.onResolve({filter:/^@workspace\/api-client-react$/},()=>({path:"calendar",namespace:"fixture"}));
  b.onResolve({filter:/^@\/lib\/bridge$/},()=>({path:"bridge",namespace:"fixture"}));
  b.onResolve({filter:/^@\/lib\/api$/},()=>({path:"errors",namespace:"fixture"}));
  b.onResolve({filter:/runtime-command-panel$/},()=>({path:"command",namespace:"fixture"}));
  b.onLoad({filter:/.*/,namespace:"fixture"},({path})=>({contents:fixtures[path],loader:"js"}));
 }}],external:["linkedom","esbuild","@replit/connectors-sdk"]});
const result=spawnSync(process.execPath,["--test","--test-force-exit",outfile],{stdio:"inherit",timeout:30000});
process.exit(result.status??1);
