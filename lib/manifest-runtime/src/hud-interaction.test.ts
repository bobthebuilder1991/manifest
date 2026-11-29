import test from "node:test";
import assert from "node:assert/strict";
import { AppSpecSchema, applyAction, createHudController, decodeEvenGesture, hudTargets, initializeRecords } from "./index.ts";
import type { HudDrafts } from "./index.ts";

const spec=AppSpecSchema.parse({
  schemaVersion:2,name:"Field station",description:"Track observations, time and samples",category:"Utilities",permissions:[],
  collections:[{id:"samples",label:"Samples",fields:[{key:"name",label:"Name",type:"text"},{key:"quantity",label:"Quantity",type:"number"}]}],
  screens:[
    {id:"counts",title:"Observations",blocks:[{id:"observations",type:"counter",label:"Observations",step:3},{id:"to_timer",type:"navigation",label:"Open timer",target:"clock"}]},
    {id:"clock",title:"Clock",blocks:[{id:"session_timer",type:"timer",label:"Session",duration:60}]},
    {id:"save",title:"Save sample",blocks:[{id:"sample_form",type:"recordForm",label:"Sample",collectionId:"samples"}]},
    {id:"history",title:"History",blocks:[{id:"samples_list",type:"collectionList",label:"Samples",collectionId:"samples",pageSize:1}]},
    {id:"info",title:"Information",blocks:[{id:"note",type:"text",label:"Information",text:"Read only."}]},
  ],
});
function fixture() {
  let records=initializeRecords(spec),now=1000,exits=0,changes=0,serialized="";
  const drafts:HudDrafts={};
  const controller=createHudController({
    spec:()=>spec,records:()=>records,drafts:()=>drafts,clearDraft:id=>{delete drafts[id]},now:()=>now,
    execute:input=>{records=applyAction(spec,records,input,now);serialized=JSON.stringify(records);},
    changed:()=>{changes++},exit:()=>{exits++},
  });
  return {controller,drafts,get records(){return records},get serialized(){return serialized},get exits(){return exits},get changes(){return changes},set now(value:number){now=value}};
}
test("official normalized click zero routes from text, list and system channels without truthiness loss",()=>{
  for(const channel of ["textEvent","listEvent","sysEvent"]) {
    for(const eventType of [0,"0","CLICK_EVENT","CLICK"])
      assert.equal(decodeEvenGesture({[channel]:{eventType,eventSource:2}}),"click");
  }
  assert.equal(decodeEvenGesture({textEvent:{containerID:1}}),"click");
  for(const value of [{sysEvent:{}},{audioEvent:{audioPcm:[1]}},{menuItemClickEvent:{itemID:1}},null,{sysEvent:{eventType:4}},{textEvent:{eventType:9}},{listEvent:{eventType:"garbage"}}])
    assert.equal(decodeEvenGesture(value),null);
});
test("system click increments generic counter, renders committed result and survives serialization",async()=>{
  const f=fixture();
  assert.match(f.controller.view().text,/Observations: 0/);
  await f.controller.event({sysEvent:{eventType:0,eventSource:2}});
  assert.equal(f.records.observations,3);
  assert.match(f.controller.view().text,/Observations: 3/);
  assert.equal(JSON.parse(f.serialized).observations,3);
  await f.controller.event({textEvent:{eventType:2}});
  assert.match(f.controller.view().focusLabel!,/ -$/);
  await f.controller.event({listEvent:{eventType:0}});
  assert.equal(f.records.observations,0);
});
test("rapid navigation retains immediate focus, navigation click works and double-click exits only at root",async()=>{
  const f=fixture();
  await f.controller.event({sysEvent:{eventType:2}});
  await f.controller.event({sysEvent:{eventType:2}});
  assert.equal(f.controller.view().focusLabel,"Open timer");
  await f.controller.event({sysEvent:{eventType:0}});
  assert.equal(f.controller.view().screenId,"clock");
  await f.controller.event({sysEvent:{eventType:3}});
  assert.equal(f.controller.view().screenId,"counts");
  assert.equal(f.exits,0);
  await f.controller.event({sysEvent:{eventType:3}});assert.equal(f.exits,1);
  await f.controller.event({sysEvent:{eventType:1}});
  assert.equal(f.controller.view().screenId,"counts","closed session rejects further navigation");
  f.controller.resume();await f.controller.event({sysEvent:{eventType:1}});
  assert.equal(f.controller.view().screenId,"info");
});
test("timer start, countdown, pause and cross-screen synchronization share actual record state",async()=>{
  const f=fixture();f.controller.selectScreen("clock");
  await f.controller.event({sysEvent:{eventType:0}});
  assert.equal(f.records.session_timer.startedAt,1000);
  f.now=6000;assert.match(f.controller.view().text,/Session: 00:55/);
  assert.match(f.controller.view().focusLabel!,/^Pause/);
  await f.controller.event({sysEvent:{eventType:0}});
  f.now=10000;assert.match(f.controller.view().text,/Session: 00:55/);
  f.controller.selectScreen("counts");f.controller.selectScreen("clock");
  assert.match(f.controller.view().focusLabel!,/^Resume/);
});
test("forms require companion input; explicit glasses Save persists once, clears draft and Undo removes record",async()=>{
  const f=fixture();f.controller.selectScreen("save");
  await f.controller.event({sysEvent:{eventType:0}});
  assert.match(f.controller.view().notice,/companion/);
  assert.equal(f.records.__manifestCollections.samples.length,0);
  f.drafts.sample_form={name:"Water",quantity:"2"};
  await f.controller.event({sysEvent:{eventType:0}});
  assert.equal(f.records.__manifestCollections.samples[0].quantity,2);
  assert.equal(f.drafts.sample_form,undefined);
  await f.controller.event({sysEvent:{eventType:0}});
  assert.equal(f.records.__manifestCollections.samples.length,1,"second click without new draft does not create a duplicate");
  await f.controller.event({sysEvent:{eventType:2}});
  assert.equal(f.controller.view().focusLabel,"Undo last action");
  await f.controller.event({sysEvent:{eventType:0}});
  assert.equal(f.records.__manifestCollections.samples.length,0);
});
test("read-only views do not mutate and supported collection pagination is actionable",async()=>{
  const f=fixture();f.controller.selectScreen("info");
  await f.controller.event({sysEvent:{eventType:0}});
  assert.match(f.controller.view().text,/Read.only/);
  assert.equal(f.serialized,"");
  for(const name of ["A","B"]) {
    f.controller.selectScreen("save");f.drafts.sample_form={name,quantity:1};await f.controller.event({sysEvent:{eventType:0}});
  }
  f.controller.selectScreen("history");
  assert.match(f.controller.view().focusLabel!,/next page/);
  await f.controller.event({sysEvent:{eventType:0}});
  assert.equal(f.records.__manifestQueries.samples_list.page,2);
  assert.match(f.controller.view().text,/B/);
});
test("pending distinct clicks queue in order; failures retain original records and remain visible",async()=>{
  let calls=0,finish!:()=>void;
  const records=initializeRecords(spec);
  const controller=createHudController({spec:()=>spec,records:()=>records,changed:()=>{},exit:()=>{},
    execute:async()=>{calls++;if(calls===1)await new Promise<void>(r=>{finish=r});throw new Error("Not saved: offline");}});
  const pending=controller.event({sysEvent:{eventType:0}});
  assert.match(controller.view().text,/Saving/);
  const second=controller.event({textEvent:{eventType:0}});
  await Promise.resolve();assert.equal(calls,1);finish();await Promise.all([pending,second]);
  assert.equal(calls,2);
  assert.match(controller.view().notice,/Not saved/);
  assert.equal(records.observations,0);
});

test("burst clicks keep captured targets and unique action IDs; exit drains writes before mandatory system confirmation",async()=>{
  let records=initializeRecords(spec),release!:()=>void,calls=0,exits=0;
  const ids=new Set<string>(),order:string[]=[];
  const controller=createHudController({spec:()=>spec,records:()=>records,changed:()=>{},
    execute:async action=>{
      if(++calls===1)await new Promise<void>(r=>release=r);
      assert.ok(!ids.has(action.actionId!));ids.add(action.actionId!);
      records=applyAction(spec,records,action);order.push(action.action);
    },exit:()=>{assert.equal(records.observations,9);order.push("system_exit");exits++;return true;}});
  const first=controller.gesture("click"),second=controller.gesture("click"),third=controller.gesture("click");
  await controller.gesture("down"); // Later navigation cannot retarget accepted increments.
  const end=controller.gesture("double");
  await controller.gesture("click");assert.match(controller.view().notice,/Exit/);
  await Promise.resolve();assert.equal(exits,0);release();
  await Promise.all([first,second,third,end]);
  assert.deepEqual(order,["increment","increment","increment","system_exit"]);
  assert.equal(ids.size,3);assert.equal(records.observations,9);assert.equal(exits,1);
  controller.resume();await controller.gesture("click");assert.equal(records.observations,6);
});

test("timer toggle bursts use committed state; reset requires separate confirmation, stops and preserves unrelated data",async()=>{
  const f=fixture();f.controller.selectScreen("clock");
  await Promise.all([f.controller.gesture("click"),f.controller.gesture("click"),f.controller.gesture("click")]);
  assert.equal(f.records.session_timer.startedAt,1000);assert.match(f.controller.view().focusLabel!,/^Pause/);
  f.now=6000;await f.controller.gesture("click");assert.equal(f.records.session_timer.remaining,55);
  assert.match(f.controller.view().focusLabel!,/^Resume/);
  await f.controller.gesture("down");assert.match(f.controller.view().focusLabel!,/^Reset/);
  await f.controller.gesture("click");assert.equal(f.records.session_timer.remaining,55);
  assert.match(f.controller.view().notice,/Reset to 1:00, stopped/);
  f.now=7000;await f.controller.gesture("click");
  assert.equal(f.records.session_timer.remaining,60);assert.equal(f.records.session_timer.startedAt,null);
  assert.equal(f.records.observations,0);assert.deepEqual(f.records.__manifestCollections.samples,[]);
  await f.controller.gesture("up");assert.match(f.controller.view().focusLabel!,/^Start/);
  await f.controller.gesture("down");await f.controller.gesture("down");await f.controller.gesture("click");
  assert.equal(f.records.session_timer.remaining,55,"Undo restores the timer's prior state");
});

test("timer reset confirmation expires or cancels on navigation; HUD bounds and action discovery are stable",async()=>{
  const f=fixture();f.controller.selectScreen("clock");await f.controller.gesture("click");
  f.now=6000;await f.controller.gesture("down");await f.controller.gesture("click");
  f.now=12000;await f.controller.gesture("click");
  assert.notEqual(f.records.session_timer.startedAt,null,"expired confirmation re-arms, never resets");
  await f.controller.gesture("up");await f.controller.gesture("down");await f.controller.gesture("click");
  assert.notEqual(f.records.session_timer.startedAt,null,"navigation cancels armed reset");
  for(const screen of spec.screens){
    f.controller.selectScreen(screen.id);const lines=f.controller.view().text.split("\n");
    assert.ok(lines.length<=9);assert.ok(lines.every(line=>line.length<=44));
    assert.match(lines[1]!,/^> /);assert.match(lines.at(-1)!,/Click: act/);
  }
});

test("bounded queue rejects excess visibly without dropping its 32 accepted actions",async()=>{
  let records=initializeRecords(spec),release!:()=>void,calls=0;
  const controller=createHudController({spec:()=>spec,records:()=>records,changed:()=>{},exit:()=>{},
    execute:async input=>{if(++calls===1)await new Promise<void>(r=>release=r);records=applyAction(spec,records,input);}});
  const pending=Array.from({length:32},()=>controller.gesture("click"));
  await controller.gesture("click");assert.match(controller.view().notice,/not accepted/);
  await Promise.resolve();release();await Promise.all(pending);
  assert.equal(records.observations,96);assert.equal(calls,32);
});

test("overlapping form saves reject duplicate pending values and retain distinct captured drafts",async()=>{
  let records=initializeRecords(spec),release!:()=>void,calls=0;
  const drafts:HudDrafts={sample_form:{name:"One",quantity:"1"}};
  const controller=createHudController({spec:()=>spec,records:()=>records,drafts:()=>drafts,
    clearDraft:id=>{delete drafts[id]},changed:()=>{},exit:()=>{},
    execute:async input=>{if(++calls===1)await new Promise<void>(r=>release=r);records=applyAction(spec,records,input);}});
  controller.selectScreen("save");
  const first=controller.gesture("click");
  await controller.gesture("click");assert.match(controller.view().notice,/already queued/);
  drafts.sample_form={name:"Two",quantity:"2"};
  const second=controller.gesture("click");
  await Promise.resolve();release();await Promise.all([first,second]);
  assert.equal(calls,2);assert.deepEqual(records.__manifestCollections.samples.map((r:any)=>r.name),["One","Two"]);
  assert.equal(drafts.sample_form,undefined);
});

test("browser-only exit does not pretend to shut down a host or lock preview controls",async()=>{
  let records=initializeRecords(spec);
  const controller=createHudController({spec:()=>spec,records:()=>records,changed:()=>{},
    execute:input=>{records=applyAction(spec,records,input)},exit:()=>"preview"});
  await controller.gesture("double");assert.match(controller.view().notice,/Browser preview/);
  await controller.gesture("click");assert.equal(records.observations,3);
});
test("hidden and read-only blocks never acquire mutation targets; form invalid numeric drafts are blocked",()=>{
  const records=initializeRecords(spec);
  assert.deepEqual(hudTargets(spec,records,"info"),[]);
  assert.equal(hudTargets(spec,records,"save",{sample_form:{name:"x",quantity:""}})[0]!.action,undefined);
  const hidden=AppSpecSchema.parse({...spec,screens:[{id:"hidden",title:"Hidden",blocks:[
    {id:"hidden_counter",label:"Hidden counter",type:"counter",visibleWhen:{key:"hidden_counter",operator:"gt",value:100}},
  ]}]});
  assert.deepEqual(hudTargets(hidden,records,"hidden"),[]);
});
