import test from "node:test";
import assert from "node:assert/strict";
import { AppSpecSchema, applyAction, getBlockValue, queryCollection, migrateRecords, hasPendingTimerEffects, renderScreen } from "./index.ts";
import { localDate, DateValueSchema } from "./collection-query.ts";

const now=Date.parse("2026-03-08T07:00:00Z");
function fixture(){
  return AppSpecSchema.parse({
    schemaVersion:2,name:"Field operations",description:"Search and manage dated work",category:"Work",permissions:[],timeZone:"America/New_York",
    collections:[
      {id:"items",label:"Work",fields:[
        {key:"name",label:"Name",type:"text"},{key:"due",label:"Due",type:"date"},{key:"at",label:"At",type:"datetime"},
        {key:"quantity",label:"Quantity",type:"number"},
        {key:"status",label:"Status",type:"enum",options:[{value:"open",label:"To do"},{value:"done",label:"Completed"}]},
      ]},
      {id:"history",label:"History",fields:[{key:"name",label:"Name",type:"text"},{key:"source",label:"Source",type:"relation",targetCollection:"items"},{key:"completed",label:"Completed",type:"date"}]},
    ],
    screens:[{id:"work",title:"Work",blocks:[
      {id:"work_list",type:"collectionList",label:"Saved work",collectionId:"items",searchable:true,searchFields:["name","status"],displayFields:["name","due"],sort:{field:"name",direction:"asc"},pageSize:5},
      {id:"work_form",type:"recordForm",label:"Add work",collectionId:"items"},
    ]},{id:"archive",title:"Archive",blocks:[
      {id:"history_list",type:"collectionList",label:"History",collectionId:"history"},
      {id:"clock",type:"timer",label:"Clock",duration:2},
    ]}],
    rules:[{id:"archive_done",event:"record.updated",collectionId:"items",when:{field:"status",operator:"eq",value:"done"},effect:"createRecord",targetCollection:"history",values:{name:{source:"event",field:"name"},source:{source:"event",field:"id"},completed:{source:"today"}}}],
  });
}
const list=(spec:ReturnType<typeof fixture>)=>spec.screens[0]!.blocks[0]!;
function create(spec:ReturnType<typeof fixture>,records={},values:Record<string,any>={}){
  return applyAction(spec,records,{action:"recordCreate",collectionId:"items",values:{name:"Follow up",due:"2026-03-07",at:"2026-03-08T01:30:00-05:00",quantity:3,status:"open",...values}},now);
}
test("strict dates reject impossible dates; offset datetimes normalize to an instant",()=>{
  const spec=fixture();
  for(const due of ["2026-02-29","2026-04-31","2026-13-01","tomorrow"])assert.throws(()=>create(spec,{}, {due}));
  assert.equal(DateValueSchema.safeParse("2024-02-29").success,true);
  assert.throws(()=>create(spec,{}, {at:"2026-03-08T01:30:00"}));
  const records=create(spec);
  assert.equal(records.__manifestCollections.items[0].at,"2026-03-08T06:30:00.000Z");
});
test("timezone relative dates respect local midnight and DST without fixed-offset arithmetic",()=>{
  const spec=fixture(),block=list(spec);
  let records=create(spec,{}, {name:"Yesterday",due:"2026-03-07"});
  records=create(spec,records,{name:"Today",due:"2026-03-08"});
  records=create(spec,records,{name:"Tomorrow",due:"2026-03-09"});
  const query=(operator:string,at=now,days?:number)=>queryCollection(spec,records,block,at,{filters:[{field:"due",operator:operator as any,days}]}).rows.map(row=>row.name);
  assert.deepEqual(query("overdue"),["Yesterday"]);
  assert.deepEqual(query("today"),["Today"]);
  assert.deepEqual(query("upcoming",now,1),["Today","Tomorrow"]);
  assert.equal(localDate(Date.parse("2026-03-08T04:59:59Z"),"America/New_York"),"2026-03-07");
  assert.deepEqual(query("overdue",Date.parse("2026-03-08T04:59:59Z")),[]);
  assert.equal(localDate(Date.parse("2026-03-09T03:59:59Z"),"America/New_York"),"2026-03-08");
  assert.equal(localDate(Date.parse("2026-03-09T04:00:00Z"),"America/New_York"),"2026-03-09");
});
test("datetime overdue compares instants and upcoming excludes past times on the same day",()=>{
  const spec=fixture(),block=list(spec);let records=create(spec,{}, {name:"Past"});
  records=create(spec,records,{name:"Future",at:"2026-03-08T04:00:00-04:00"});
  assert.deepEqual(queryCollection(spec,records,block,now,{filters:[{field:"at",operator:"overdue"}]}).rows.map(row=>row.name),["Past"]);
  assert.deepEqual(queryCollection(spec,records,block,now,{filters:[{field:"at",operator:"upcoming",days:0}]}).rows.map(row=>row.name),["Future"]);
});
test("search, AND filters, deterministic sort and pagination survive serialization",()=>{
  const spec=fixture();let records={};
  for(let i=0;i<12;i++)records=create(spec,records,{name:`Stock ${String(i).padStart(2,"0")}`,quantity:i});
  records=applyAction(spec,records,{action:"query",blockId:"work_list",query:{text:"stock",filters:[{field:"quantity",operator:"gte",value:2},{field:"quantity",operator:"lte",value:10}],sort:{field:"quantity",direction:"desc"},pageSize:5,page:2}},now);
  const result=queryCollection(spec,JSON.parse(JSON.stringify(records)),list(spec),now);
  assert.equal(result.total,9);assert.equal(result.pageCount,2);assert.deepEqual(result.rows.map(row=>row.quantity),[5,4,3,2]);
  assert.equal((getBlockValue(list(spec),records,now,spec) as any[]).length,4);
  assert.match(renderScreen(spec,records,"work",now),/Stock 05/);
});
test("enum values reject labels and arbitrary free text; searches include labels",()=>{
  const spec=fixture();
  assert.throws(()=>create(spec,{}, {status:"Completed"}),/valid Status/);
  assert.throws(()=>create(spec,{}, {status:"arbitrary"}));
  const records=create(spec);
  assert.equal(queryCollection(spec,records,list(spec),now,{text:"To do"}).total,1);
  assert.throws(()=>applyAction(spec,records,{action:"query",blockId:"work_list",query:{filters:[{field:"status",operator:"eq",value:"Completed"}]}},now),/Unknown enum/);
});
test("invalid query fields, comparisons, timezones and prototype identifiers fail validation",()=>{
  const spec=fixture(),records=create(spec);
  for(const filter of [{field:"missing",operator:"eq",value:1},{field:"name",operator:"overdue"},{field:"quantity",operator:"gt",value:"3"},{field:"due",operator:"before",value:"2026-02-30"}])
    assert.throws(()=>applyAction(spec,records,{action:"query",blockId:"work_list",query:{filters:[filter as any]}},now));
  assert.throws(()=>applyAction(spec,records,{action:"query",blockId:"work_list",query:{sort:{field:"unknown",direction:"asc"}}},now));
  assert.equal(AppSpecSchema.safeParse({...spec,timeZone:"Atlantis/Nowhere"}).success,false);
  assert.throws(()=>applyAction(spec,records,{action:"query",blockId:"work_list",query:{sort:{field:"constructor",direction:"asc"}}},now));
});
test("completed record events create history once, calculate aggregates, and undo atomically",()=>{
  const spec=fixture();let records=create(spec);
  const id=records.__manifestCollections.items[0].id;
  records=applyAction(spec,records,{action:"recordUpdate",collectionId:"items",recordId:id,values:{status:"done"},actionId:"completion-1"},now);
  assert.equal(records.__manifestCollections.history.length,1);
  assert.equal(records.__manifestCollections.history[0].source,id);
  assert.equal(records.__manifestCollections.history[0].completed,"2026-03-08");
  const count={id:"count",type:"aggregate",label:"Count",collectionId:"history",aggregate:"count"} as const;
  assert.equal(getBlockValue(count,records,now,spec),1);
  const duplicate=applyAction(spec,records,{action:"recordUpdate",collectionId:"items",recordId:id,values:{status:"done"},actionId:"completion-1"},now);
  assert.deepEqual(duplicate,records);
  const undone=applyAction(spec,duplicate,{action:"undo"},now);
  assert.equal(undone.__manifestCollections.history.length,0);
  assert.equal(undone.__manifestCollections.items[0].status,"open");
  const redone=applyAction(spec,undone,{action:"recordUpdate",collectionId:"items",recordId:id,values:{status:"done"},actionId:"completion-2"},now);
  assert.equal(redone.__manifestCollections.history.length,1);
  const repeated=applyAction(spec,redone,{action:"recordUpdate",collectionId:"items",recordId:id,values:{quantity:9}},now);
  assert.equal(repeated.__manifestCollections.history.length,1);
});
test("foreground timer effects are idempotent per run and undo does not immediately re-create",()=>{
  const spec=fixture();
  spec.rules=[{id:"timer_log",event:"timer.completed",blockId:"clock",effect:"createRecord",targetCollection:"history",values:{name:{source:"literal",value:"Cycle ended"},completed:{source:"today"}}}];
  let records=applyAction(spec,{}, {action:"start",blockId:"clock"},now);
  assert.equal(hasPendingTimerEffects(spec,records,now+1999),false);
  assert.equal(hasPendingTimerEffects(spec,records,now+2000),true);
  records=applyAction(spec,records,{action:"tick"},now+2000);
  assert.equal(records.__manifestCollections.history.length,1);
  assert.equal(hasPendingTimerEffects(spec,records,now+3000),false);
  records=applyAction(spec,records,{action:"pause",blockId:"clock"},now+3000);
  records=applyAction(spec,records,{action:"start",blockId:"clock"},now+3001);
  assert.equal(hasPendingTimerEffects(spec,records,now+3002),false,"pause/resume must not produce another completion for the same run");
  records=applyAction(spec,records,{action:"undo"},now+3002);
  records=applyAction(spec,records,{action:"undo"},now+3002);
  records=applyAction(spec,records,{action:"tick"},now+4000);
  assert.equal(records.__manifestCollections.history.length,1);
  records=applyAction(spec,records,{action:"undo"},now+4000);
  assert.equal(records.__manifestCollections.history.length,0);
  assert.equal(hasPendingTimerEffects(spec,records,now+5000),false);
  records=applyAction(spec,records,{action:"reset",blockId:"clock"},now+5000);
  records=applyAction(spec,records,{action:"start",blockId:"clock"},now+5000);
  records=applyAction(spec,records,{action:"tick"},now+7000);
  assert.equal(records.__manifestCollections.history.length,1);
});
test("invalid derived writes roll back the whole source action; creation rules never cascade",()=>{
  const spec=fixture();const records=create(spec),before=JSON.stringify(records),id=records.__manifestCollections.items[0].id;
  spec.rules![0]!.values!.completed={source:"literal",value:"not a date"};
  assert.throws(()=>applyAction(spec,records,{action:"recordUpdate",collectionId:"items",recordId:id,values:{status:"done"}},now));
  assert.equal(JSON.stringify(records),before);
  spec.rules![0]!.values!.completed={source:"today"};
  spec.rules!.push({id:"no_cascade",event:"record.created",collectionId:"history",effect:"createRecord",targetCollection:"items",values:{name:{source:"literal",value:"Must not cascade"}}});
  const completed=applyAction(spec,records,{action:"recordUpdate",collectionId:"items",recordId:id,values:{status:"done"}},now);
  assert.equal(completed.__manifestCollections.history.length,1);
  assert.equal(completed.__manifestCollections.items.length,1);
});
test("record-created events and per-revision effects are idempotent across request retries",()=>{
  const spec=fixture();
  spec.rules![0]!.event="record.created";spec.rules![0]!.when=undefined;
  let records=create(spec);
  assert.equal(records.__manifestCollections.history.length,1);
  spec.rules![0]!.event="record.updated";spec.rules![0]!.oncePerRecord=false;
  const recordId=records.__manifestCollections.items[0].id;
  records=applyAction(spec,records,{action:"recordUpdate",collectionId:"items",recordId,values:{quantity:4},actionId:"revision-one"},now);
  const next=applyAction(spec,records,{action:"recordUpdate",collectionId:"items",recordId,values:{quantity:5},actionId:"revision-two"},now);
  assert.equal(next.__manifestCollections.history.length,3);
  assert.deepEqual(applyAction(spec,next,{action:"recordUpdate",collectionId:"items",recordId,values:{quantity:5},actionId:"revision-two"},now),next);
  assert.equal(Object.keys(next.__manifestRuntime.processed).length,1,"updates overwrite a marker rather than accumulating revision keys");
});
test("edits, rollback, offline serialization and app isolation retain records, queries and stable choices",()=>{
  const spec=fixture();let records=create(spec);
  records=applyAction(spec,records,{action:"query",blockId:"work_list",query:{text:"follow"}},now);
  const next=structuredClone(spec);next.description="Edited description";next.collections![0]!.fields.push({key:"note",label:"Note",type:"text"});
  const migrated=migrateRecords(spec,next,JSON.parse(JSON.stringify(records)));
  assert.equal(migrated.__manifestCollections.items[0].id,records.__manifestCollections.items[0].id);
  assert.equal(queryCollection(next,migrated,list(next),now).total,1);
  assert.equal(queryCollection(spec,migrateRecords(next,spec,migrated),list(spec),now).total,1);
  assert.equal(queryCollection(spec,{},list(spec),now).total,0);
});
test("reference searches use names and stable reference filters not user-entered names",()=>{
  const spec=fixture();let records=create(spec),id=records.__manifestCollections.items[0].id;
  records=applyAction(spec,records,{action:"recordUpdate",collectionId:"items",recordId:id,values:{status:"done"}},now);
  const history=spec.screens[1]!.blocks[0]!;history.searchable=true;
  assert.equal(queryCollection(spec,records,history,now,{text:"Follow up",filters:[{field:"source",operator:"eq",value:id}]}).total,1);
  assert.equal(queryCollection(spec,records,history,now,{filters:[{field:"source",operator:"eq",value:"Follow up"}]}).total,0);
});
