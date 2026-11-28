import test from "node:test";
import assert from "node:assert/strict";
import { AppSpecSchema, activeWarnings, applyAction, canUndo, getBlockValue, initializeRecords, isVisible, migrateRecords, queryCollection, renderScreen, validateDefinition } from "./index.ts";

const spec=AppSpecSchema.parse({
  schemaVersion:1,name:"Field lab",description:"Track samples and compute their mean",category:"Utilities",permissions:[],
  screens:[
    {id:"home",title:"Field samples",blocks:[
      {id:"samples",type:"counter",label:"Samples",initial:0,step:2},
      {id:"clock",type:"timer",label:"Observe",duration:90},
      {id:"go",type:"navigation",label:"Measurements",target:"measurements"},
    ]},
    {id:"measurements",title:"Measurements",blocks:[
      {id:"entry",type:"form",label:"Temperature",fields:[{key:"a",label:"First",type:"number"},{key:"b",label:"Second",type:"number"}]},
      {id:"average",type:"calculation",label:"Mean",operation:"average",operands:["a","b"]},
      {id:"checks",type:"checklist",label:"Preparation",items:["Calibrate","Record"]},
    ]},
  ],
});
test("valid unfamiliar field-lab definition passes schema and estimated HUD constraints",()=>{
  assert.equal(validateDefinition(spec).valid,true);
});
test("rejects arbitrary code and unknown capabilities",()=>{
  assert.equal(AppSpecSchema.safeParse({...spec,code:"fetch(secret)"}).success,false);
  assert.equal(AppSpecSchema.safeParse({...spec,screens:[{id:"home",title:"Unsafe",blocks:[{id:"x",type:"javascript",label:"Execute"}]}]}).success,false);
});
test("counter actions are immutable and honor the defined step",()=>{
  const original={};
  const result=applyAction(spec,original,{blockId:"samples",action:"increment"});
  assert.equal(result.samples,2);assert.deepEqual(original,{});
  assert.equal(applyAction(spec,result,{blockId:"samples",action:"decrement"}).samples,0);
});
test("only declared actions can run",()=>{
  assert.throws(()=>applyAction(spec,{}, {blockId:"go",action:"increment"}));
  assert.throws(()=>applyAction(spec,{}, {blockId:"unknown",action:"reset"}));
});
test("timer uses elapsed wall time and does not run below zero",()=>{
  const initial=applyAction(spec,{}, {blockId:"clock",action:"start"},1000);
  const block=spec.screens[0]!.blocks[1]!;
  assert.equal(getBlockValue(block,initial,11000),80);
  const paused=applyAction(spec,initial,{blockId:"clock",action:"pause"},11000);
  assert.equal(getBlockValue(block,paused,21000),80);
  assert.equal(getBlockValue(block,initial,1e6),0);
});
test("forms validate number values and calculations do not execute expressions",()=>{
  const result=applyAction(spec,{}, {blockId:"entry",action:"submit",values:{a:12,b:16}});
  assert.equal(getBlockValue(spec.screens[1]!.blocks[1]!,result),14);
  assert.throws(()=>applyAction(spec,{}, {blockId:"entry",action:"submit",values:{a:"1+process.exit()",b:10}}));
  assert.throws(()=>applyAction(spec,{}, {blockId:"entry",action:"submit",values:{a:"",b:10}}));
});
test("checklists persist independent item state and reject invalid indexes",()=>{
  const a=applyAction(spec,{}, {blockId:"checks",action:"toggle",index:1});
  assert.deepEqual(a.checks,[false,true]);
  assert.throws(()=>applyAction(spec,a,{blockId:"checks",action:"toggle",index:4}));
});
test("conditions resolve form values and enforce control visibility",()=>{
  const block={...spec.screens[0]!.blocks[0]!,visibleWhen:{key:"a",operator:"gt" as const,value:10}};
  const conditioned=AppSpecSchema.parse({...spec,screens:[{...spec.screens[0],blocks:[block]},spec.screens[1]]});
  assert.equal(isVisible(block,{entry:{a:5}}),false);
  assert.throws(()=>applyAction(conditioned,{entry:{a:5}},{blockId:"samples",action:"increment"}));
  assert.equal(applyAction(conditioned,{entry:{a:20}},{blockId:"samples",action:"increment"}).samples,2);
});
test("invalid navigation and duplicated identifiers cannot pass",()=>{
  const broken=structuredClone(spec);broken.screens[0]!.blocks[2]!.target="missing";
  assert.equal(AppSpecSchema.safeParse(broken).success,false);
  const duplicate=structuredClone(spec);duplicate.screens[0]!.blocks[1]!.id="samples";
  assert.equal(AppSpecSchema.safeParse(duplicate).success,false);
});
test("definition rollback can retain the same records without mutation",()=>{
  const records=applyAction(spec,{}, {blockId:"samples",action:"increment"});
  const next=AppSpecSchema.parse({...spec,name:"Edited lab"});
  assert.equal(getBlockValue(next.screens[0]!.blocks[0]!,records),2);
  assert.equal(getBlockValue(spec.screens[0]!.blocks[0]!,records),2);
});
test("preview renders the selected screen, not an invented screen",()=>{
  assert.match(renderScreen(spec,{},"home"),/FIELD SAMPLES/);
  assert.match(renderScreen(spec,{},"measurements"),/MEASUREMENTS/);
});
test("division by zero is a readable error",()=>{
  const quotient={id:"divide",type:"calculation" as const,label:"Divide",operation:"quotient" as const,operands:["a","b"]};
  assert.equal(getBlockValue(quotient,{entry:{a:4,b:0}}),"Cannot divide by zero");
});
test("reserved property names and excessive layouts are rejected",()=>{
  assert.equal(AppSpecSchema.safeParse({...spec,screens:[{id:"constructor",title:"Bad",blocks:spec.screens[0]!.blocks}]}).success,false);
  const busy=structuredClone(spec);
  busy.screens[1]!.blocks.push({id:"too_much",type:"text",label:"Long",text:"x".repeat(180)});
  assert.equal(validateDefinition(busy).valid,false);
});

const courtLedger=AppSpecSchema.parse({
  schemaVersion:2,name:"Court Ledger",description:"Track live play and completed games",category:"Work",permissions:[],
  collections:[
    {id:"teams",label:"Teams",fields:[{key:"name",label:"Team",type:"text"}]},
    {id:"players",label:"Players",fields:[
      {key:"name",label:"Player",type:"text"},{key:"fouls",label:"Fouls",type:"number"},
      {key:"team_id",label:"Team",type:"relation",targetCollection:"teams"},
    ]},
    {id:"games",label:"Completed game records",fields:[
      {key:"game",label:"Game",type:"text"},{key:"team_id",label:"Team",type:"relation",targetCollection:"teams"},
      {key:"opponent",label:"Opponent",type:"text"},{key:"points",label:"Points",type:"number"},
      {key:"won",label:"Won",type:"boolean"},{key:"played_on",label:"Played on",type:"date"},
    ]},
  ],
  rules:[{id:"foul_warning",event:"record.updated",collectionId:"players",when:{field:"fouls",operator:"gte",value:5},effect:"warning",message:"Five fouls reached"}],
  screens:[
    {id:"score_screen",title:"Live play",blocks:[
      {id:"points",type:"counter",label:"Team A points",initial:0},
      {id:"team_b_points",type:"counter",label:"Team B points",initial:0},
      {id:"game_time",type:"timer",label:"Game timer",duration:600},
    ]},
    {id:"stats_screen",title:"Game stats",blocks:[
      {id:"team_a_rate",type:"calculation",label:"Team A points/min",operation:"rate_per_minute",operands:["points"],durationSource:"game_time"},
      {id:"team_b_rate",type:"calculation",label:"Team B points/min",operation:"rate_per_minute",operands:["team_b_points"],durationSource:"game_time"},
      {id:"win_pct",type:"aggregate",label:"Historical win rate",collectionId:"games",aggregate:"percent",groupBy:"team_id",filter:{field:"won",operator:"eq",value:true}},
    ]},
    {id:"player_screen",title:"Players",blocks:[
      {id:"player_rows",type:"collectionList",label:"Roster",collectionId:"players"},
      {id:"player_entry",type:"recordForm",label:"Player record",collectionId:"players"},
    ]},
    {id:"history_screen",title:"Game history",blocks:[
      {id:"game_rows",type:"collectionList",label:"Completed games",collectionId:"games"},
      {id:"game_entry",type:"recordForm",label:"Record a game",collectionId:"games"},
    ]},
  ],
});
function makeCourtRecord(records: Record<string, any>, collectionId: string, values: Record<string, unknown>, now=1000) {
  return applyAction(courtLedger,records,{collectionId,action:"recordCreate",values},now);
}

test("scoreboard can execute the requested 5–1 score without app-specific logic",()=>{
  let records=initializeRecords(courtLedger);
  for(let i=0;i<5;i++)records=applyAction(courtLedger,records,{blockId:"points",action:"increment"},1000+i);
  records=applyAction(courtLedger,records,{blockId:"team_b_points",action:"increment"},1006);
  const hud=renderScreen(courtLedger,records,"score_screen",1006);
  assert.match(hud,/Team A points: 5/);
  assert.match(hud,/Team B points: 1/);
});

test("manually recorded games update generic per-team historical win percentages",()=>{
  let records=initializeRecords(courtLedger);
  records=makeCourtRecord(records,"teams",{name:"North"});
  records=makeCourtRecord(records,"teams",{name:"South"});
  const [north,south]=records.__manifestCollections.teams;
  records=makeCourtRecord(records,"games",{game:"Final 1",team_id:north.id,opponent:"South",points:21,won:true,played_on:"2026-10-01"});
  records=makeCourtRecord(records,"games",{game:"Final 1",team_id:south.id,opponent:"North",points:18,won:false,played_on:"2026-10-01"});
  records=makeCourtRecord(records,"games",{game:"Final 2",team_id:north.id,opponent:"South",points:17,won:false,played_on:"2026-10-08"});
  records=makeCourtRecord(records,"games",{game:"Final 2",team_id:south.id,opponent:"North",points:19,won:true,played_on:"2026-10-08"});
  const rates=getBlockValue(courtLedger.screens[1]!.blocks[2]!,records,1000,courtLedger);
  assert.deepEqual(rates.map((row:any)=>[row.label,row.value,row.total]),[["North",50,2],["South",50,2]]);
  assert.equal(records.__manifestCollections.games.length,4);
});

test("player-level foul updates trigger five-foul screen warnings and undo",()=>{
  let records=initializeRecords(courtLedger);
  records=makeCourtRecord(records,"teams",{name:"Blue"});
  const team=records.__manifestCollections.teams[0];
  records=makeCourtRecord(records,"players",{name:"Ari",team_id:team.id,fouls:4});
  const player=records.__manifestCollections.players[0];
  records=applyAction(courtLedger,records,{collectionId:"players",action:"recordUpdate",recordId:player.id,values:{fouls:5}},2000);
  assert.deepEqual(activeWarnings(courtLedger,records,2000).map(w=>w.message),["Five fouls reached"]);
  assert.match(renderScreen(courtLedger,records,"player_screen",2000),/Five fouls reached/);
  assert.equal(canUndo(records),true);
  records=applyAction(courtLedger,records,{action:"undo"},3000);
  assert.equal(records.__manifestCollections.players[0].fouls,4);
  assert.deepEqual(activeWarnings(courtLedger,records,3000),[]);
});

test("per-minute rates and timer rules use foreground elapsed time",()=>{
  let records=initializeRecords(courtLedger);
  for(let i=0;i<9;i++) records=applyAction(courtLedger,records,{blockId:"points",action:"increment"},1000);
  records=applyAction(courtLedger,records,{blockId:"team_b_points",action:"increment"},1000);
  records=applyAction(courtLedger,records,{blockId:"game_time",action:"start"},1000);
  assert.equal(getBlockValue(courtLedger.screens[1]!.blocks[0]!,records,181000,courtLedger),3);
  assert.equal(Math.round(getBlockValue(courtLedger.screens[1]!.blocks[1]!,records,181000,courtLedger)*100)/100,0.33);
  const timed=AppSpecSchema.parse({...courtLedger,rules:[{id:"timer_done",event:"timer.completed",blockId:"game_time",effect:"warning",message:"Timer finished"}]});
  assert.deepEqual(activeWarnings(timed,records,601001).map(w=>w.message),["Timer finished"]);
  assert.deepEqual(activeWarnings(timed,records,1000),[]);
});

test("collection relationships reject dangling links and restrict referenced deletes",()=>{
  let records=initializeRecords(courtLedger);
  assert.throws(()=>makeCourtRecord(records,"players",{name:"No team",team_id:"missing",fouls:0}),/Unknown related record/);
  records=makeCourtRecord(records,"teams",{name:"Green"});
  const team=records.__manifestCollections.teams[0];
  records=makeCourtRecord(records,"players",{name:"Jo",team_id:team.id,fouls:0});
  assert.throws(()=>applyAction(courtLedger,records,{collectionId:"teams",action:"recordDelete",recordId:team.id}),/still referenced/);
  const broken=AppSpecSchema.safeParse({...courtLedger,collections:courtLedger.collections?.map(c=>c.id==="players"?{...c,fields:[...c.fields,{key:"invalid_link",label:"Unknown",type:"relation",targetCollection:"missing"}]}:c)});
  assert.equal(broken.success,false);
});

test("inventory and habit apps share the generic record and aggregate runtime",()=>{
  const inventory=AppSpecSchema.parse({
    schemaVersion:2,name:"Inventory",description:"Track stock",category:"Work",permissions:[],
    collections:[{id:"items",label:"Items",fields:[{key:"name",label:"Item",type:"text"},{key:"quantity",label:"Quantity",type:"number"}]}],
    screens:[{id:"stock",title:"Stock",blocks:[
      {id:"item_list",type:"collectionList",label:"Items",collectionId:"items"},
      {id:"item_form",type:"recordForm",label:"Add item",collectionId:"items"},
      {id:"total",type:"aggregate",label:"Units on hand",collectionId:"items",aggregate:"sum",aggregateField:"quantity"},
    ]}],rules:[],
  });
  const stock=applyAction(inventory,initializeRecords(inventory),{collectionId:"items",action:"recordCreate",values:{name:"Cups",quantity:12}});
  assert.equal(getBlockValue(inventory.screens[0]!.blocks[2]!,stock,1000,inventory),12);
  const habits=AppSpecSchema.parse({
    schemaVersion:2,name:"Habit log",description:"Track daily habits",category:"Wellness",permissions:[],
    collections:[{id:"habit_days",label:"Habit days",fields:[{key:"habit",label:"Habit",type:"text"},{key:"day",label:"Date",type:"date"},{key:"done",label:"Completed",type:"boolean"}]}],
    screens:[{id:"daily",title:"Daily habits",blocks:[
      {id:"habit_list",type:"collectionList",label:"Recent days",collectionId:"habit_days"},
      {id:"habit_entry",type:"recordForm",label:"Log today",collectionId:"habit_days"},
      {id:"completion",type:"aggregate",label:"Completion rate",collectionId:"habit_days",aggregate:"percent",groupBy:"habit",filter:{field:"done",operator:"eq",value:true}},
    ]}],rules:[],
  });
  let days=initializeRecords(habits);
  days=applyAction(habits,days,{collectionId:"habit_days",action:"recordCreate",values:{habit:"Reading",day:"2026-11-27",done:true}});
  days=applyAction(habits,days,{collectionId:"habit_days",action:"recordCreate",values:{habit:"Reading",day:"2026-11-26",done:false}});
  assert.equal(getBlockValue(habits.screens[0]!.blocks[2]!,days,1000,habits)[0]?.value,50);
});

test("repository Inventory Check demo fixture validates and supports searchable persistent records",async()=>{
  const {readFile}=await import("node:fs/promises");
  const fixture=JSON.parse(await readFile(new URL("../../../examples/demo-apps/inventory-check/definition.json",import.meta.url),"utf8"));
  const spec=AppSpecSchema.parse(fixture);
  let records=initializeRecords(spec);
  records=applyAction(spec,records,{collectionId:"items",action:"recordCreate",values:{name:"Demo wrench",quantity:2,condition:"ready",inspection_date:"2026-12-01"}});
  records=applyAction(spec,records,{action:"query",blockId:"item_list",query:{text:"wrench"}});
  assert.equal(queryCollection(spec,JSON.parse(JSON.stringify(records)),spec.screens[0]!.blocks[0]!).total,1);
  assert.equal(getBlockValue(spec.screens[0]!.blocks[2]!,records,1000,spec),2);
});

test("collection state is isolated between apps using the same generic definition",()=>{
  const first=initializeRecords(courtLedger);
  const second=initializeRecords(courtLedger);
  const changed=makeCourtRecord(first,"teams",{name:"Private team"});
  assert.equal(changed.__manifestCollections.teams.length,1);
  assert.deepEqual(second.__manifestCollections.teams,[]);
  assert.notEqual(changed.__manifestCollections,second.__manifestCollections);
});

test("conversational collection migrations retain stable records and map renamed fields",()=>{
  const prior=AppSpecSchema.parse({
    schemaVersion:2,name:"Stock",description:"Track inventory",category:"Work",permissions:[],
    collections:[{id:"old_items",label:"Old items",fields:[{key:"name",label:"Name",type:"text"},{key:"quantity",label:"Quantity",type:"number"}]}],
    screens:[{id:"old_stock",title:"Old stock",blocks:[{id:"old_list",type:"collectionList",label:"Items",collectionId:"old_items"}]}],
  });
  let records=initializeRecords(prior);
  records=applyAction(prior,records,{collectionId:"old_items",action:"recordCreate",values:{name:"Tape",quantity:7}},1000);
  const row=records.__manifestCollections.old_items[0];
  const next=AppSpecSchema.parse({
    schemaVersion:2,name:"Stock",description:"Track storage",category:"Work",permissions:[],
    collections:[{id:"items",label:"Items",fields:[{key:"name",label:"Name",type:"text"},{key:"stock",label:"On hand",type:"number"}]}],
    screens:[{id:"stock",title:"Stock",blocks:[{id:"item_list",type:"collectionList",label:"Items",collectionId:"items"}]}],
    migrations:[{fromCollection:"old_items",toCollection:"items",fields:{quantity:"stock"}}],
  });
  const migrated=migrateRecords(prior,next,records);
  assert.deepEqual(migrated.__manifestCollections.items,[{...row,stock:7}]);
  assert.deepEqual(migrated.__manifestCollections.old_items,[row]);
  assert.equal(migrated.__manifestRuntime.undo.length,1);
});

test("migrations copy every record and support field renames within the same collection",()=>{
  const prior=AppSpecSchema.parse({
    schemaVersion:2,name:"Stock book",description:"Track workshop stock",category:"Work",permissions:[],
    collections:[{id:"stock",label:"Stock",fields:[{key:"quantity",label:"Quantity",type:"number"}]}],
    screens:[{id:"home",title:"Stock",blocks:[{id:"stock_list",label:"Stock",type:"collectionList",collectionId:"stock"}]}],
  });
  let records=initializeRecords(prior);
  for(const quantity of [3,7,11]) records=applyAction(prior,records,{collectionId:"stock",action:"recordCreate",values:{quantity}});
  const renamed=AppSpecSchema.parse({...prior,
    collections:[{id:"items",label:"Items",fields:[{key:"units",label:"Units",type:"number"}]}],
    screens:[{id:"home",title:"Stock",blocks:[{id:"stock_list",label:"Stock",type:"collectionList",collectionId:"items"}]}],
    migrations:[{fromCollection:"stock",toCollection:"items",fields:{quantity:"units"}}],
  });
  const migrated=migrateRecords(prior,renamed,records);
  assert.deepEqual(migrated.__manifestCollections.items.map((row:any)=>row.units),[3,7,11]);
  assert.deepEqual(migrated.__manifestCollections.items.map((row:any)=>row.id),records.__manifestCollections.stock.map((row:any)=>row.id));
  const within=AppSpecSchema.parse({...prior,
    collections:[{id:"stock",label:"Stock",fields:[{key:"units",label:"Units",type:"number"}]}],
    migrations:[{fromCollection:"stock",toCollection:"stock",fields:{quantity:"units"}}],
  });
  const same=migrateRecords(prior,within,records);
  assert.deepEqual(same.__manifestCollections.stock.map((row:any)=>row.units),[3,7,11]);
  assert.deepEqual(same.__manifestCollections.stock.map((row:any)=>row.quantity),[3,7,11]);
  assert.equal(records.__manifestCollections.stock[0].units,undefined,"input data must not be mutated");
});

test("larger legacy apps can add screens without changing the per-screen HUD limits",()=>{
  const expanded={...spec,screens:Array.from({length:16},(_,index)=>({
    id:`screen_${index}`,title:`Screen ${index+1}`,
    blocks:[{id:`text_${index}`,type:"text",label:"Note",text:"A short readable note"}],
  }))};
  assert.equal(validateDefinition(expanded).valid,true);
  assert.equal(AppSpecSchema.safeParse({...expanded,screens:[...expanded.screens,{
    id:"screen_extra",title:"Too many",blocks:[{id:"extra_text",type:"text",label:"Note",text:"Extra"}],
  }]}).success,false);
  assert.equal(AppSpecSchema.safeParse({...expanded,screens:[{
    id:"overcrowded",title:"Too many controls",blocks:Array.from({length:5},(_,index)=>({
      id:`extra_${index}`,type:"counter",label:"Count",
    })),
  }]}).success,false);
});

test("rule, relation and per-minute definitions reject invalid references",()=>{
  const badRule=AppSpecSchema.safeParse({...courtLedger,rules:[{id:"bad_rule",event:"record.updated",collectionId:"absent",when:{field:"fouls",operator:"gte",value:5},effect:"warning",message:"Alert"}]});
  assert.equal(badRule.success,false);
  const badRate=AppSpecSchema.safeParse({...courtLedger,screens:[{...courtLedger.screens[0]!,blocks:[...courtLedger.screens[0]!.blocks,{id:"bad_rate",type:"calculation",label:"Rate",operation:"rate_per_minute",operands:["points"],durationSource:"points"}]}]});
  assert.equal(badRate.success,false);
  assert.equal(validateDefinition(courtLedger).valid,true);
});
