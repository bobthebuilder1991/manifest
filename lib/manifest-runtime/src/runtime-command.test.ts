import test from "node:test";
import assert from "node:assert/strict";
import {AppSpecSchema,initializeRecords,applyAction} from "./index.ts";
import {executeRuntimeCommand,validateRuntimeCommandPlan,RuntimePlannerActionSchema,RuntimeCommandClarification,interpretRuntimeCommand,RuntimeCommandPlanningError,runtimeSemanticFocus} from "./runtime-command.ts";

const spec=AppSpecSchema.parse({schemaVersion:2,name:"Trail register",description:"Track field observations",category:"Utilities",permissions:[],
  collections:[{id:"items",label:"Samples",fields:[{key:"name",label:"Name",type:"text"},{key:"amount",label:"Amount",type:"number"}]}],
  screens:[{id:"home",title:"Observations",blocks:[{id:"count",type:"counter",label:"Observations",step:2},{id:"clock",type:"timer",label:"Session",duration:60}]},
    {id:"history",title:"Samples",blocks:[{id:"list",type:"collectionList",label:"Samples",collectionId:"items",searchable:true},
      {id:"form",type:"recordForm",label:"Sample",collectionId:"items"}]}]});
const action=(value:Record<string,unknown>)=>({kind:"action",label:"Perform action",action:value});
const ready=(steps:unknown[])=>({status:"ready",message:"Review proposed actions",steps});
const nav={kind:"navigate",label:"Open samples",screenId:"history"};
test("generic ordered deltas and timers persist; grouped undo and replay receipts survive serialization",()=>{
  const before=initializeRecords(spec);
  const plan=ready([action({action:"adjust",blockId:"count",delta:3}),action({action:"adjust",blockId:"count",delta:2}),action({action:"start",blockId:"clock"})]);
  const result=executeRuntimeCommand(spec,before,"home",plan,"unique-command-1",true);
  assert.equal(result.records.count,5);assert.equal(before.count,0);
  assert.equal(result.records.__manifestRuntime.undo.length,1);
  const replay=executeRuntimeCommand(spec,JSON.parse(JSON.stringify(result.records)),"home",plan,"unique-command-1",true);
  assert.equal(replay.duplicate,true);assert.equal(replay.records.count,5);
  const undone=applyAction(spec,result.records,{action:"undo"});
  assert.equal(undone.count,0);assert.equal(undone.clock.startedAt,null);
  assert.equal(executeRuntimeCommand(spec,undone,"home",plan,"unique-command-1",true).duplicate,true);
});
test("navigate, create, filter, and read run in order without app-specific phrases",()=>{
  const plan=ready([nav,action({action:"recordCreate",collectionId:"items",values:{name:"Quartz",amount:4}}),
    action({action:"query",blockId:"list",query:{text:"Quartz"}}),{kind:"read",label:"Read samples",blockId:"list"}]);
  const result=executeRuntimeCommand(spec,{},"home",plan,"sample-command-1",true);
  assert.equal(result.finalScreenId,"history");assert.equal(result.records.__manifestCollections.items.length,1);
  assert.match(result.querySummaries[0]!,/Quartz/);
});
test("record update and deletion require explicit confirmation; invalid last action never partly mutates",()=>{
  const records=applyAction(spec,{}, {action:"recordCreate",collectionId:"items",values:{name:"Clay",amount:1}});
  const id=records.__manifestCollections.items[0].id;
  const plan=ready([nav,action({action:"recordDelete",collectionId:"items",recordId:id})]);
  assert.equal(validateRuntimeCommandPlan(spec,records,"home",plan).requiresConfirmation,true);
  assert.throws(()=>executeRuntimeCommand(spec,records,"home",plan,"sample-command-2",false),/Confirm/);
  assert.throws(()=>executeRuntimeCommand(spec,records,"home",ready([action({action:"adjust",blockId:"count",delta:5}),action({action:"start",blockId:"missing"})]),"sample-command-3",true));
  assert.equal(records.count,0);assert.equal(records.__manifestCollections.items.length,1);
});
test("unknown tools, arbitrary code, planner action IDs, tick and hidden controls are denied",()=>{
  for(const value of [{action:"eval",code:"process.exit()"},{action:"tick"},{action:"increment",blockId:"count",actionId:"model-owned"}]){
    assert.throws(()=>validateRuntimeCommandPlan(spec,{},"home",ready([action(value)])));
  }
  const hidden=AppSpecSchema.parse({...spec,screens:[{...spec.screens[0],blocks:[{...spec.screens[0]!.blocks[0],visibleWhen:{key:"count",operator:"gt",value:5}}]},spec.screens[1]]});
  assert.throws(()=>validateRuntimeCommandPlan(hidden,{},"home",ready([action({action:"increment",blockId:"count"})])));
});
test("hosted Hub only; unknown navigation and combined undo are rejected",()=>{
  assert.equal(validateRuntimeCommandPlan(spec,{},"home",ready([{kind:"hub",label:"Open Hub"}])).navigateToHub,true);
  assert.throws(()=>validateRuntimeCommandPlan(spec,{},"home",ready([{kind:"hub",label:"Open Hub"}]),"standalone"));
  assert.throws(()=>validateRuntimeCommandPlan(spec,{},"home",ready([{kind:"navigate",label:"Bad",screenId:"unknown"}])));
  assert.throws(()=>validateRuntimeCommandPlan(spec,{},"home",ready([action({action:"undo"}),nav])));
});
test("clarification and unsupported results never execute actions; other-screen actions require navigation",()=>{
  assert.throws(()=>validateRuntimeCommandPlan(spec,{},"home",{status:"clarification",message:"Which sample?",question:"Which sample?",steps:[action({action:"increment",blockId:"count"})]}));
  assert.equal(validateRuntimeCommandPlan(spec,{},"home",{status:"unsupported",message:"Use Calendar panel for external writes.",steps:[]}).actions.length,0);
  assert.throws(()=>validateRuntimeCommandPlan(spec,{},"home",ready([action({action:"recordCreate",collectionId:"items",values:{name:"x"}})])),/Navigate/);
});
for(const domain of [
  {name:"Inventory log",collection:"stock",label:"Stock",field:"quantity",value:12},
  {name:"Habit log",collection:"habits",label:"Habits",field:"streak",value:4},
]){
  test(`${domain.name} supports typed record commands, statistics, update confirmation, undo and serialization`,()=>{
    const app=AppSpecSchema.parse({schemaVersion:2,name:domain.name,description:"Independent generic records",category:"Work",permissions:[],
      collections:[{id:domain.collection,label:domain.label,fields:[{key:"title",label:"Title",type:"text"},{key:domain.field,label:domain.field,type:"number"}]}],
      screens:[{id:"records",title:domain.label,blocks:[
        {id:"entry",type:"recordForm",label:"Entry",collectionId:domain.collection},
        {id:"rows",type:"collectionList",label:"Records",collectionId:domain.collection,searchable:true},
        {id:"sum",type:"aggregate",label:"Total",collectionId:domain.collection,aggregate:"sum",aggregateField:domain.field}]}]});
    const created=executeRuntimeCommand(app,{},"records",ready([
      action({action:"recordCreate",collectionId:domain.collection,values:{title:"Example", [domain.field]:domain.value}}),
      {kind:"read",label:"Total",blockId:"sum"}]),"domain-create-1",true);
    assert.match(created.querySummaries[0]!,new RegExp(String(domain.value)));
    const id=created.records.__manifestCollections[domain.collection][0].id;
    const updated=executeRuntimeCommand(app,created.records,"records",ready([action({action:"recordUpdate",collectionId:domain.collection,recordId:id,values:{[domain.field]:domain.value+1}})]),"domain-update-1",true);
    const restored=executeRuntimeCommand(app,JSON.parse(JSON.stringify(updated.records)),"records",ready([action({action:"undo"})]),"domain-undo-1",true);
    assert.equal(restored.records.__manifestCollections[domain.collection][0][domain.field],domain.value);
  });
}

export const inventoryCommandFixture=AppSpecSchema.parse({schemaVersion:2,name:"Supply levels",description:"Disposable stock commands",category:"Work",permissions:[],
  collections:[{id:"products",label:"Products",fields:[{key:"name",label:"Product",type:"text"},{key:"quantity",label:"Quantity",type:"number"},{key:"reorder_point",label:"Reorder point",type:"number"}]}],
  screens:[{id:"home",title:"Home",blocks:[{id:"units",type:"aggregate",label:"Units",collectionId:"products",aggregate:"sum",aggregateField:"quantity"}]},
    {id:"stock",title:"Stock",blocks:[{id:"products_list",type:"collectionList",label:"Products",collectionId:"products",searchable:true}]}]});
function inventoryState(){
  let records={};
  for(const values of [{name:"Orange Juice",quantity:20,reorder_point:5},{name:"Water",quantity:50,reorder_point:10},{name:"Flour",quantity:8,reorder_point:12}])
    records=applyAction(inventoryCommandFixture,records,{action:"recordCreate",collectionId:"products",values});
  return records as Record<string,any>;
}
function salePlan(records:Record<string,any>,collectionQuery=false){
  return ready([{kind:"navigate",label:"Stock",screenId:"stock"},
    action({action:"recordAdjust",collectionId:"products",recordId:records.__manifestCollections.products[0].id,match:{name:"Orange Juice"},adjustments:{quantity:-17}}),
    action({action:"query",...(collectionQuery?{collectionId:"products"}:{blockId:"products_list"}),query:{text:"",filters:[{field:"quantity",operator:"lte",valueField:"reorder_point"}],page:1,pageSize:50}}),
    {kind:"read",label:"Read stock",blockId:"products_list"}]);
}
test("exact sale scenario computes 20-17, then queries all post-mutation row-specific thresholds; atomic, persisted and undoable",()=>{
  const before=inventoryState(),plan=salePlan(before);
  assert.throws(()=>executeRuntimeCommand(inventoryCommandFixture,before,"home",plan,"sale-confirm-1",false),/Confirm/);
  assert.equal(before.__manifestCollections.products[0].quantity,20);
  const result=executeRuntimeCommand(inventoryCommandFixture,before,"home",plan,"sale-confirm-1",true);
  assert.equal(result.records.__manifestCollections.products[0].quantity,3);
  assert.equal(result.records.__manifestCollections.products[1].quantity,50);
  assert.match(result.querySummaries[0]!,/Orange Juice/);assert.match(result.querySummaries[0]!,/Flour/);assert.doesNotMatch(result.querySummaries[0]!,/Water/);
  assert.match(validateRuntimeCommandPlan(inventoryCommandFixture,before,"home",plan).plan.steps[1]!.label,/20 → 3/);
  const saved=JSON.parse(JSON.stringify(result.records));
  assert.equal(executeRuntimeCommand(inventoryCommandFixture,saved,"stock",plan,"sale-confirm-1",true).duplicate,true);
  assert.equal(applyAction(inventoryCommandFixture,saved,{action:"undo"}).__manifestCollections.products[0].quantity,20);
});
test("provider's original collection-scoped query resolves only one visible list without relaxing other schema checks",()=>{
  const before=inventoryState();
  assert.equal(executeRuntimeCommand(inventoryCommandFixture,before,"home",salePlan(before,true),"old-query-repro",true).records.__manifestCollections.products[0].quantity,3);
  assert.throws(()=>RuntimePlannerActionSchema.parse({action:"query",collectionId:"products",query:{}}));
  const ambiguous=AppSpecSchema.parse({...inventoryCommandFixture,screens:[inventoryCommandFixture.screens[0],{...inventoryCommandFixture.screens[1],blocks:[...inventoryCommandFixture.screens[1]!.blocks,{...inventoryCommandFixture.screens[1]!.blocks[0],id:"second_list"}]}]});
  assert.throws(()=>validateRuntimeCommandPlan(ambiguous,before,"home",salePlan(before,true)),/which visible list/);
});
test("duplicate record names clarify without changes; mismatched IDs, invalid arithmetic and filters fail atomically",()=>{
  const records=inventoryState();
  const duplicate=applyAction(inventoryCommandFixture,records,{action:"recordCreate",collectionId:"products",values:{name:"Orange Juice",quantity:40,reorder_point:6}});
  assert.throws(()=>executeRuntimeCommand(inventoryCommandFixture,duplicate,"home",salePlan(duplicate),"ambiguous-sale",true),RuntimeCommandClarification);
  assert.equal(duplicate.__manifestCollections.products[0].quantity,20);
  for(const change of [
    {adjustments:{name:-1}}, {adjustments:{quantity:Infinity}}, {adjustments:{quantity:"quantity-17"}},
    {adjustments:{unknown:-17}}, {match:{name:"Water"}}, {recordId:"missing-record"},
  ]){
    const plan=salePlan(records) as any;
    Object.assign(plan.steps[1].action,change);
    assert.throws(()=>executeRuntimeCommand(inventoryCommandFixture,records,"home",plan,"invalid-sale-test",true));
    assert.equal(records.__manifestCollections.products[0].quantity,20);
  }
  const badFilter=salePlan(records) as any;badFilter.steps[2].action.query.filters[0].valueField="name";
  assert.throws(()=>executeRuntimeCommand(inventoryCommandFixture,records,"home",badFilter,"invalid-filter-1",true),/numeric/);
  assert.equal(records.__manifestCollections.products[0].quantity,20);
});
test("technical output errors repair internally once; validation and records are never relaxed",async()=>{
  const before=inventoryState();let calls=0;
  const validated=await interpretRuntimeCommand(inventoryCommandFixture,before,"home","hosted",async feedback=>{
    calls++;
    if(calls===1){assert.equal(feedback,undefined);return JSON.stringify(ready([action({action:"eval",code:"arbitrary()"})]));}
    assert.ok(feedback);return JSON.stringify(salePlan(before));
  });
  assert.equal(calls,2);assert.equal(validated.plan.status,"ready");
  assert.equal(before.__manifestCollections.products[0].quantity,20);
  let badCalls=0;
  await assert.rejects(interpretRuntimeCommand(inventoryCommandFixture,before,"home","hosted",async()=>{
    badCalls++;return JSON.stringify(ready([action({action:"eval"})]));
  }),RuntimeCommandPlanningError);
  assert.equal(badCalls,2);assert.equal(before.__manifestCollections.products[0].quantity,20);
});
test("genuine ambiguity is not retried into a guess or partial execution",async()=>{
  const before=inventoryState();let calls=0;
  const result=await interpretRuntimeCommand(inventoryCommandFixture,before,"home","hosted",async()=>{
    calls++;return JSON.stringify({status:"clarification",message:"Which product?",question:"Which product do you mean?",steps:[]});
  });
  assert.equal(calls,1);assert.equal(result.actions.length,0);
  assert.equal(before.__manifestCollections.products[0].quantity,20);
});
test("contextual references use accepted app-local focus; manual mutation clears stale focus",()=>{
  const before=inventoryState();
  const result=executeRuntimeCommand(inventoryCommandFixture,before,"home",salePlan(before),"focus-command-1",true);
  const focus=runtimeSemanticFocus(inventoryCommandFixture,JSON.parse(JSON.stringify(result.records)));
  assert.equal(focus.record?.name,"Orange Juice");assert.equal(focus.record?.quantity,3);
  assert.equal(runtimeSemanticFocus(inventoryCommandFixture,before).record,undefined);
  const manual=applyAction(inventoryCommandFixture,result.records,{action:"recordUpdate",collectionId:"products",
    recordId:before.__manifestCollections.products[1].id,values:{quantity:49}});
  assert.equal(runtimeSemanticFocus(inventoryCommandFixture,manual).record,undefined);
});
for(const domain of [{name:"Study planner",noun:"Physics",field:"hours_left",limit:"planned_hours",initial:9,delta:-4,threshold:6},
  {name:"Habit tracker",noun:"Reading",field:"sessions",limit:"weekly_goal",initial:1,delta:2,threshold:5}]){
  test(`${domain.name}: relative mutation, derived field filter and read use the same executor`,()=>{
    const app=AppSpecSchema.parse({schemaVersion:2,name:domain.name,description:"Generic relative records",category:"Work",permissions:[],
      collections:[{id:"entries",label:"Entries",fields:[{key:"name",label:"Name",type:"text"},{key:domain.field,label:"Current",type:"number"},{key:domain.limit,label:"Target",type:"number"}]}],
      screens:[{id:"entry_screen",title:"Entries",blocks:[{id:"entries_list",label:"Entries",type:"collectionList",collectionId:"entries"}]}]});
    const records=applyAction(app,{}, {action:"recordCreate",collectionId:"entries",values:{name:domain.noun,[domain.field]:domain.initial,[domain.limit]:domain.threshold}});
    const plan=ready([action({action:"recordAdjust",collectionId:"entries",recordId:records.__manifestCollections.entries[0].id,match:{name:domain.noun},adjustments:{[domain.field]:domain.delta}}),
      action({action:"query",blockId:"entries_list",query:{filters:[{field:domain.field,operator:"lt",valueField:domain.limit}]}}),{kind:"read",label:"Read",blockId:"entries_list"}]);
    const result=executeRuntimeCommand(app,records,"entry_screen",plan,"unrelated-relative",true);
    assert.equal(result.records.__manifestCollections.entries[0][domain.field],domain.initial+domain.delta);
    assert.match(result.querySummaries[0]!,new RegExp(domain.noun));
  });
}
