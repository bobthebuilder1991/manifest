import test from "node:test";
import assert from "node:assert/strict";
import {AppSpecSchema,applyAction,queryCollection,getBlockValue,hasEvenHost,migrateRecords} from "./index.ts";
import {executeRuntimeCommand} from "./runtime-command.ts";

const predicate={field:"amount",operator:"lte" as const,valueField:"boundary"};
const zero={field:"amount",operator:"lte" as const,value:0};
const legacy=AppSpecSchema.parse({schemaVersion:2,name:"Supplies",description:"Compare each supply with its reorder boundary",category:"Work",permissions:[],
  collections:[{id:"supplies",label:"Supplies",fields:[
    {key:"name",label:"Name",type:"text"},{key:"amount",label:"Amount",type:"number"},{key:"boundary",label:"Reorder boundary",type:"number"}]}],
  screens:[{id:"restock",title:"Restock",blocks:[
    {id:"list",type:"collectionList",label:"Out of stock",collectionId:"supplies",filter:zero},
    {id:"count",type:"aggregate",label:"Out of stock",collectionId:"supplies",aggregate:"count",filter:zero},
    {id:"entry",type:"recordForm",label:"Supply",collectionId:"supplies"}]}]});
function records(){
  let state={};
  for(const values of [{name:"Orange Juice",amount:3,boundary:5},{name:"Flour",amount:8,boundary:12},{name:"Water",amount:50,boundary:10}])
    state=applyAction(legacy,state,{action:"recordCreate",collectionId:"supplies",values});
  return state as Record<string,any>;
}
const query=(filters:unknown[],replaceFilters=true)=>({kind:"action",label:"Check supplies",action:{action:"query",blockId:"list",query:{text:"",page:1,filters,replaceFilters}}});
const ready=(steps:unknown[])=>({status:"ready",message:"Review the command",steps});
test("independent threshold query replaces legacy zero view, reads automatically and leaves saved definition intact",()=>{
  const before=records(),definition=JSON.stringify(legacy);
  assert.equal(queryCollection(legacy,before,legacy.screens[0]!.blocks[0]!).total,0);
  const result=executeRuntimeCommand(legacy,before,"restock",ready([query([predicate])]),"semantic-query-1",true);
  assert.match(result.querySummaries[0]!,/Found 2 matching records in Supplies \(Amount at or below each record's Reorder boundary/);
  assert.match(result.querySummaries[0]!,/Orange Juice.*Amount: 3.*Reorder boundary: 5/);
  assert.match(result.querySummaries[0]!,/Flour.*Amount: 8.*Reorder boundary: 12/);
  assert.doesNotMatch(result.querySummaries[0]!,/Water|Page 1|__manifest|[{}]/);
  assert.equal(queryCollection(legacy,result.records,legacy.screens[0]!.blocks[0]!).total,2);
  assert.equal(JSON.stringify(legacy),definition);
  assert.deepEqual(result.records.__manifestCollections,before.__manifestCollections);
  const cleared=applyAction(legacy,result.records,{action:"query",blockId:"list",query:{page:1}});
  assert.equal(queryCollection(legacy,cleared,legacy.screens[0]!.blocks[0]!).total,0);
});
test("found case adds twelve relative to current state and answers about all remaining low records after mutation",()=>{
  const before=records(),row=before.__manifestCollections.supplies[0];
  const result=executeRuntimeCommand(legacy,before,"restock",ready([
    {kind:"action",label:"Found a case",action:{action:"recordAdjust",collectionId:"supplies",recordId:row.id,match:{name:"Orange Juice"},adjustments:{amount:12}}},
    query([predicate]),
  ]),"semantic-found-case",true);
  assert.equal(result.records.__manifestCollections.supplies[0].amount,15);
  assert.match(result.querySummaries[0]!,/Found 1 matching record in Supplies/);
  assert.match(result.querySummaries[0]!,/Flour/);
  assert.doesNotMatch(result.querySummaries[0]!,/Orange Juice|Water/);
  const undone=applyAction(legacy,result.records,{action:"undo"});
  assert.equal(undone.__manifestCollections.supplies[0].amount,3);
  assert.deepEqual(before.__manifestCollections.supplies[0],row);
});
test("no matches is an explicit factual answer, not an empty all-records list",()=>{
  let state=records();
  for(const row of state.__manifestCollections.supplies)state=applyAction(legacy,state,{action:"recordUpdate",collectionId:"supplies",recordId:row.id,values:{amount:99}});
  const result=executeRuntimeCommand(legacy,state,"restock",ready([query([predicate])]),"semantic-none-low",true);
  assert.equal(result.querySummaries[0],"No Supplies match Amount at or below each record's Reorder boundary.");
});
test("explicit zero remains different from a per-row threshold and default AND semantics remain compatible",()=>{
  const state=records();
  const list=legacy.screens[0]!.blocks[0]!;
  assert.equal(queryCollection(legacy,state,list,Date.now(),{filters:[predicate]}).total,0);
  assert.equal(queryCollection(legacy,state,list,Date.now(),{replaceFilters:true,filters:[predicate]}).total,2);
  const result=executeRuntimeCommand(legacy,state,"restock",ready([query([zero])]),"semantic-zero-only",true);
  assert.equal(result.querySummaries[0],"No Supplies match Amount at or below 0.");
});
const bound=AppSpecSchema.parse({...legacy,collections:legacy.collections!.map(c=>({...c,predicates:[{id:"below_boundary",label:"Needs replenishment",condition:predicate}]})),
  screens:[{...legacy.screens[0],blocks:legacy.screens[0]!.blocks.map(b=>b.type==="recordForm"?b:{...b,filter:undefined,predicateId:"below_boundary"})}]});
test("one declared predicate governs both saved list and aggregate, including nonzero and equality cases",()=>{
  let state=records();
  const row=state.__manifestCollections.supplies[0];
  state=applyAction(bound,state,{action:"recordUpdate",collectionId:"supplies",recordId:row.id,values:{amount:5}});
  assert.equal(getBlockValue(bound.screens[0]!.blocks[1]!,state,Date.now(),bound),2);
  assert.equal(queryCollection(bound,state,bound.screens[0]!.blocks[0]!).total,2);
  const migrated=migrateRecords(legacy,bound,state);
  assert.deepEqual(migrated.__manifestCollections,state.__manifestCollections);
});
test("semantic validation rejects contradictory zero operands, wrong operators, missing predicates and bad field types",()=>{
  for(const patch of [{filter:zero},{filter:{...predicate,operator:"lt"}},{predicateId:"missing"}])
    assert.equal(AppSpecSchema.safeParse({...bound,screens:[{...bound.screens[0],blocks:[{...bound.screens[0]!.blocks[0],...patch}]}]}).success,false);
  assert.equal(AppSpecSchema.safeParse({...bound,collections:bound.collections!.map(c=>({...c,fields:c.fields.map(f=>f.key==="boundary"?{...f,type:"text"}:f)}))}).success,false);
});
test("unrelated attainment view uses strict personal goals and returns deterministic no-match answers at completion",()=>{
  const habits=AppSpecSchema.parse({...bound,name:"Study goals",collections:[{...bound.collections![0],label:"Study plans",fields:[
    {key:"name",label:"Course",type:"text"},{key:"amount",label:"Sessions",type:"number"},{key:"boundary",label:"Personal goal",type:"number"}],
    predicates:[{id:"below_boundary",label:"Unfinished goals",condition:{...predicate,operator:"lt"}}]}]});
  let state=records();
  const row=state.__manifestCollections.supplies[0];
  state=applyAction(habits,state,{action:"recordUpdate",collectionId:"supplies",recordId:row.id,values:{amount:5}});
  const result=executeRuntimeCommand(habits,state,"restock",ready([{kind:"read",label:"Read goals",blockId:"list"}]),"semantic-study-goals",true);
  assert.match(result.querySummaries[0]!,/Found 1 matching record in Study plans \(Sessions less than each record's Personal goal/);
  assert.match(result.querySummaries[0]!,/Flour/);
  assert.doesNotMatch(result.querySummaries[0]!,/Orange Juice|Water/);
});
test("SDK stub presence is not host capability; Flutter and official simulator transports are recognized",()=>{
  assert.equal(hasEvenHost({EvenAppBridge:{createStartUpPageContainer(){}}}),false);
  assert.equal(hasEvenHost(undefined),false);
  assert.equal(hasEvenHost({flutter_inappwebview:{callHandler(){}}}),true);
  assert.equal(hasEvenHost({__TAURI__:{core:{invoke(){}}}}),true);
  assert.equal(hasEvenHost({__TAURI_INTERNALS__:{invoke(){}}}),true);
});
