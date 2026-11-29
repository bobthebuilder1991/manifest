import test from "node:test";
import assert from "node:assert/strict";
import {AppSpecSchema,connectedScreens,displaySpec,createConnectedCalendar,createHudController,createScreenMenu,initializeRecords} from "./index.ts";
const spec=AppSpecSchema.parse({schemaVersion:1,name:"A new relationship tool",description:"Private contacts",category:"Utilities",permissions:[],
  screens:["contacts","follow_ups","overdue"].map(id=>({id,title:id,blocks:[{id:id+"_text",type:"text",label:"Info",text:"Private app data"}]}))});
const event=(id:string,start="2026-11-30T10:00:00-05:00")=>({id,summary:`A long meeting ${id} `.repeat(8),start,end:"2026-11-30T15:15:00Z"});
const flush=()=>new Promise(r=>setTimeout(r,0));
test("granted runtime projection adds Calendar without editing legacy definition or records",()=>{
  const before=JSON.stringify(spec),records=initializeRecords(spec),old=structuredClone(records);
  assert.equal(connectedScreens(spec,[]).spec,spec);
  const p=connectedScreens(spec,["calendar.read"]);
  assert.equal(p.spec.screens.length,4);assert.equal(p.spec.screens[3]!.title,"Calendar");
  assert.equal(JSON.stringify(spec),before);assert.deepEqual(records,old);
  assert.ok([...createScreenMenu(p.spec).screenByItemId.values()].includes(p.calendarScreenId!));
});
test("stable IDs avoid collisions and all 16 saved screens survive overflow",()=>{
  const original=AppSpecSchema.parse({...spec,screens:Array.from({length:16},(_,i)=>({...spec.screens[0]!,id:i?"page_"+i:"manifest_connected_calendar",
    blocks:[{...spec.screens[0]!.blocks[0]!,id:"info_"+i}]}))});
  const p=connectedScreens(original,["calendar.read"]);
  assert.notEqual(p.calendarScreenId,"manifest_connected_calendar");assert.equal(p.spec.screens.length,17);
  assert.equal(displaySpec(p.spec).screens.length,17);
  assert.equal(AppSpecSchema.safeParse(p.spec).success,false,"authoring validation remains strict");
  assert.throws(()=>displaySpec({...p.spec,screens:p.spec.screens.map((s,i)=>i===16?{...s,title:"Untrusted"}:s)}));
  assert.ok(createScreenMenu(p.spec).overflowScreenIds.includes(p.calendarScreenId!));
});
test("Calendar enters automatically, fetches once and consumes gestures without writes",async()=>{
  const calls:unknown[]=[],p=connectedScreens(spec,["calendar.read"]);
  const calendar=createConnectedCalendar({changed(){},read:async(id,range)=>{calls.push([id,range]);return{events:[event("one")]};}});
  let writes=0;
  const controller=createHudController({spec:()=>p.spec,records:()=>({}),execute:()=>{writes++;},changed(){},exit(){}});
  controller.selectScreen(p.calendarScreenId!);calendar.enter("owner-app");calendar.enter("owner-app");
  assert.equal(calendar.busy,true);assert.match(calendar.view()!.text,/Reading your authorized/);
  await flush();assert.equal(calls.length,1);assert.equal(calendar.view()!.event!.id,"one");
  calendar.gesture("click");assert.equal(calendar.view()!.mode,"details");
  assert.ok(calendar.view()!.detailPages>1);calendar.gesture("down");assert.equal(calendar.view()!.detailPage,1);
  calendar.gesture("click");assert.equal(calendar.view()!.mode,"main");assert.equal(writes,0);
});
test("pagination reaches every result, deduplicates stable IDs and sorts real times",async()=>{
  const calls:string[]=[],calendar=createConnectedCalendar({changed(){},read:async(_id,range)=>{
    calls.push(range.pageToken??"first");return range.pageToken?{events:[event("two"),event("three","2026-12-01T15:00:00Z")]}:{events:[event("two")],nextPageToken:"next"};}});
  calendar.enter("a");await flush();calendar.gesture("down");assert.equal(calendar.view()!.action,"loadMore");
  calendar.gesture("click");calendar.gesture("click");await flush();
  assert.deepEqual(calls,["first","next"]);assert.equal(calendar.view()!.presentation.events!.length,2);
  assert.equal(calendar.view()!.event!.id,"two");calendar.gesture("down");assert.equal(calendar.view()!.event!.id,"three");
});
test("empty agenda, all-day and timezone are factual",async()=>{
  const calendar=createConnectedCalendar({changed(){},timeZone:()=>"America/New_York",read:async()=>({events:[]})});
  calendar.enter("a");await flush();assert.match(calendar.view()!.text,/No events/);
  assert.equal(calendar.gesture("click"),"close");assert.equal(calendar.key,undefined);
  const days=createConnectedCalendar({changed(){},timeZone:()=>"America/New_York",
    read:async()=>({events:[event("timed"),{id:"day",summary:"All-day event",start:"2026-11-30",end:"2026-12-01",allDay:true}]})});
  days.enter("b");await flush();assert.equal(days.view()!.event!.id,"day");assert.match(days.view()!.text,/All day/);
  days.gesture("down");assert.match(days.view()!.text,/10:00/);assert.ok(days.view()!.text.includes("America/New_York"));
});
test("denied/reconnect reads show no stale events and retry is read-only",async()=>{
  let fail=false,calls=0;
  const calendar=createConnectedCalendar({changed(){},read:async()=>{calls++;if(fail)throw Error("Reconnect your Google account");return{events:[event("private")]};}});
  calendar.enter("a");await flush();fail=true;calendar.refresh();
  assert.equal(calendar.view()!.presentation.events,undefined);await flush();
  assert.match(calendar.view()!.text,/Calendar unavailable/);assert.equal(calendar.view()!.presentation.events,undefined);
  fail=false;calendar.gesture("click");await flush();assert.equal(calls,3);assert.equal(calendar.view()!.event!.id,"private");
});
test("reentry refreshes, late responses cannot cross apps or restore dismissed data",async()=>{
  let finish!:(data:{events:ReturnType<typeof event>[]})=>void,calls=0;
  const calendar=createConnectedCalendar({changed(){},read:async id=>{calls++;if(id==="a")return new Promise(r=>{finish=r;});return{events:[event(id)]};}});
  calendar.enter("a");calendar.leave();calendar.enter("b");await flush();
  finish({events:[event("private-a")]});await flush();assert.equal(calendar.view()!.event!.id,"b");
  calendar.leave();calendar.enter("b");await flush();assert.equal(calls,3);
  calendar.leave();assert.equal(calendar.view(),undefined);
});
test("idle privacy clears snapshots; active navigation renews idle but not absolute expiry",async()=>{
  let now=Date.parse("2026-11-29T12:00:00Z"),calls=0;
  const calendar=createConnectedCalendar({changed(){},now:()=>now,read:async()=>{calls++;return{events:[event("one")]};}});
  calendar.enter("a");await flush();now+=45_000;calendar.gesture("down");now+=30_000;
  assert.ok(calendar.view()!.presentation.events,"active browsing preserves the dated snapshot");
  now+=30_001;
  assert.equal(calendar.view()!.presentation.events,undefined);assert.match(calendar.view()!.text,/cleared for privacy/);
  calendar.gesture("click");await flush();assert.equal(calls,2);
  for(let i=0;i<7;i++){now+=45_000;calendar.gesture("up");}
  assert.equal(calendar.view()!.presentation.events,undefined,"absolute cap cannot be extended by navigation");
});
test("host double press dismisses private data but remains a single host-owned action",async()=>{
  const calendar=createConnectedCalendar({changed(){},read:async()=>({events:[event("one")]})});
  calendar.enter("a");await flush();assert.equal(calendar.gesture("double"),"hostDouble");assert.equal(calendar.view(),undefined);
});
test("unconfigured standalone read has an explicit secure-service/offline limitation",async()=>{
  const calendar=createConnectedCalendar({changed(){}});calendar.enter("export");await flush();
  assert.match(calendar.error,/authenticated Manifest Hub/);assert.equal(calendar.view()!.presentation.events,undefined);
});
