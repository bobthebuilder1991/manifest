import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import { db, pool, manifestApps, manifestVersions } from "@workspace/db";
import { AppSpecSchema, applyAction, canUndo, validateDefinition, queryCollection, createHudController, initializeRecords,executeRuntimeCommand } from "@workspace/manifest-runtime";
import { unzipSync, strFromU8 } from "fflate";
import { readFile } from "node:fs/promises";
import "./calendar.integration.test";
import "./app-transport.integration.test";
import "./hub-planner.test";
import "./device.integration.test";
import {
  appView, buildEditContext, createOwnedApp, editOwnedApp, editPreservationErrors,
  HttpError, loadOwnedEditContext, ownedApp, newVersion, generateApp,
} from "./manifest-service";
import { manifestRouter } from "../routes/manifest";
import { buildRelease, downloadCache } from "./manifest-export";
import sharp from "sharp";
import { build } from "esbuild";
import { dirname, join } from "node:path";
import {planOwnedRuntime,executeOwnedRuntime,runtimeModelContext,generateRuntimePlan} from "./runtime-command-service";

const owner="verification_"+randomUUID();
const fixture=AppSpecSchema.parse({
  schemaVersion:1,name:"Sample count",description:"Count observations and prepare a field visit",category:"Utilities",permissions:[],
  screens:[{id:"home",title:"Observations",blocks:[{id:"count",type:"counter",label:"Samples",initial:0}]}],
});
test("informal request survives one bounded schema repair unchanged; unresolved output errors do not blame wording",async()=>{
  const command="uh add a couple, no wait three, n don't mess with anything else yeah";
  let calls=0;
  const result=await generateRuntimePlan(command,fixture,{},"home","hosted",[],undefined,async(messages,maxTokens)=>{
    calls++;assert.equal(maxTokens,4096);
    assert.ok(messages.some(m=>m.role==="user"&&m.content===command));
    assert.match(messages[0]!.content,/slang/);
    return JSON.stringify({status:"ready",message:"Review",steps:[{kind:"action",label:"Add samples",action:calls===1
      ?{action:"eval"}:{action:"adjust",blockId:"count",delta:3}}]});
  });
  assert.equal(calls,2);assert.equal(result.status,"ready");
  await assert.rejects(generateRuntimePlan(command,fixture,{},"home","hosted",[],undefined,async()=>"{broken"),
    error=>error instanceof HttpError&&error.status===422&&!/rephras|smaller|formal syntax/i.test(error.message));
});
test("runtime plans use owned canonical data, persist atomically, replay once, and deny other users",async()=>{
  const app=await createOwnedApp(fixture,owner,"Disposable runtime command test");
  const generator=async()=>({status:"ready" as const,message:"Review",steps:[{kind:"action" as const,label:"Add samples",
    action:{action:"adjust",blockId:"count",delta:3}}],requiresConfirmation:false,confirmationReasons:[],finalScreenId:"home",navigateToHub:false});
  try{
    const plan=await planOwnedRuntime(owner,app.id,"add three samples","home",[],generator as any);
    assert.ok("planToken" in plan&&plan.planToken);
    const token=(plan as any).planToken;
    await assert.rejects(executeOwnedRuntime(owner+"-other",app.id,token,true),/not found/);
    const [a,b]=await Promise.all([executeOwnedRuntime(owner,app.id,token,true),executeOwnedRuntime(owner,app.id,token,true)]);
    assert.equal(a.app.records.count,3);assert.equal(b.app.records.count,3);
    assert.equal((await ownedApp(app.id,owner)).records.count,3);
    const context=JSON.stringify(runtimeModelContext(fixture,{count:3,__manifestCommands:[{token:"private-token"}],__manifestRuntime:{undo:["private-history"]}},"home"));
    assert.ok(!context.includes("private-token")&&!context.includes("private-history"));
  }finally{await db.delete(manifestApps).where(eq(manifestApps.id,app.id));}
});
test("runtime plan cannot overwrite intervening data or definition edits",async()=>{
  const app=await createOwnedApp(fixture,owner,"Disposable runtime stale test");
  const generator=async()=>({status:"ready" as const,message:"Review",steps:[{kind:"action" as const,label:"Add",
    action:{action:"increment",blockId:"count"}}],requiresConfirmation:false,confirmationReasons:[],finalScreenId:"home",navigateToHub:false});
  try{
    const plan=await planOwnedRuntime(owner,app.id,"add sample","home",[],generator as any);
    const current=await ownedApp(app.id,owner);
    await db.update(manifestApps).set({records:applyAction(fixture,current.records,{action:"increment",blockId:"count"})}).where(eq(manifestApps.id,app.id));
    await assert.rejects(executeOwnedRuntime(owner,app.id,(plan as any).planToken,true),/changed/);
    assert.equal((await ownedApp(app.id,owner)).records.count,1);
    await assert.rejects(planOwnedRuntime(owner+"-other",app.id,"add","home",[],generator as any),/not found/);
  }finally{await db.delete(manifestApps).where(eq(manifestApps.id,app.id));}
});
test("relative record command persists atomically with post-mutation filters, confirmation, replay and undo",async()=>{
  const spec=AppSpecSchema.parse({schemaVersion:2,name:"Disposable stock",description:"Generic numeric record updates",category:"Work",permissions:[],
    collections:[{id:"products",label:"Products",fields:[{key:"name",label:"Name",type:"text"},{key:"quantity",label:"Quantity",type:"number"},{key:"reorder_point",label:"Reorder point",type:"number"}]}],
    screens:[{id:"home",title:"Home",blocks:[{id:"count",label:"Count",type:"counter"}]},
      {id:"stock",title:"Stock",blocks:[{id:"products_list",type:"collectionList",label:"Products",collectionId:"products"}]}]});
  const app=await createOwnedApp(spec,owner,"Disposable exact inventory regression");
  let records=applyAction(spec,{}, {action:"recordCreate",collectionId:"products",values:{name:"Orange Juice",quantity:20,reorder_point:5}});
  records=applyAction(spec,records,{action:"recordCreate",collectionId:"products",values:{name:"Water",quantity:50,reorder_point:10}});
  await db.update(manifestApps).set({records}).where(eq(manifestApps.id,app.id));
  const generator=async()=>({status:"ready",message:"Review changes",steps:[
    {kind:"navigate",label:"Stock",screenId:"stock"},
    {kind:"action",label:"Adjust stock",action:{action:"recordAdjust",collectionId:"products",recordId:records.__manifestCollections.products[0].id,match:{name:"Orange Juice"},adjustments:{quantity:-17}}},
    {kind:"action",label:"Filter stock",action:{action:"query",blockId:"products_list",query:{filters:[{field:"quantity",operator:"lte",valueField:"reorder_point"}]}}},
    {kind:"read",label:"Read stock",blockId:"products_list"}],requiresConfirmation:true,confirmationReasons:["Change stock"],finalScreenId:"stock",navigateToHub:false});
  try{
    const planned=await planOwnedRuntime(owner,app.id,"We just sold 17 bottles of Orange Juice. Update my inventory and show me which products need restocking.","home",[],generator as any);
    const token=(planned as any).planToken;
    await assert.rejects(executeOwnedRuntime(owner,app.id,token,false),/Confirm/);
    assert.equal((await ownedApp(app.id,owner)).records.__manifestCollections.products[0].quantity,20);
    await assert.rejects(executeOwnedRuntime(owner+"other",app.id,token,true),/not found/);
    const saved=await executeOwnedRuntime(owner,app.id,token,true);
    assert.match(saved.querySummaries[0]!,/Orange Juice/);assert.doesNotMatch(saved.querySummaries[0]!,/Water/);
    assert.equal(saved.finalScreenId,"stock");
    const replay=await executeOwnedRuntime(owner,app.id,token,true);assert.match(replay.message,/already saved/);
    const persisted=await ownedApp(app.id,owner);
    assert.equal(persisted.records.__manifestCollections.products[0].quantity,3);
    const response=await postComposeAs(owner,{action:"undo"},`/apps/${app.id}/action`);
    assert.equal(response.status,200);
    assert.equal((await ownedApp(app.id,owner)).records.__manifestCollections.products[0].quantity,20);
  }finally{await db.delete(manifestApps).where(eq(manifestApps.id,app.id));}
});
test("LIVE runtime planner interprets an unfamiliar observation command (real provider, opt-in)",{
  skip:process.env.RUN_LIVE_RUNTIME_COMMAND_TEST!=="1",
},async()=>{
  const plan=await generateRuntimePlan("Add three observations, then tell me the new total.",fixture,initializeRecords(fixture),"home");
  assert.equal(plan.status,"ready");
  assert.ok(plan.steps.some(s=>s.kind==="action"));
  assert.ok(plan.steps.some(s=>s.kind==="read"));
});
const genericFixture=AppSpecSchema.parse({
  schemaVersion:2,name:"Generic activity log",description:"Track related records with rules and summaries",category:"Work",permissions:[],
  collections:[
    {id:"groups",label:"Groups",fields:[{key:"name",label:"Name",type:"text"}]},
    {id:"entries",label:"Entries",fields:[
      {key:"name",label:"Entry",type:"text"},{key:"amount",label:"Amount",type:"number"},
      {key:"group_id",label:"Group",type:"relation",targetCollection:"groups"},
    ]},
  ],
  screens:[{id:"records",title:"Records",blocks:[
    {id:"entries_list",type:"collectionList",label:"Entries",collectionId:"entries"},
    {id:"entry_form",type:"recordForm",label:"Add entry",collectionId:"entries"},
    {id:"total",type:"aggregate",label:"Total",collectionId:"entries",aggregate:"sum",aggregateField:"amount"},
  ]}],
  rules:[{id:"large_entry",event:"record.created",collectionId:"entries",when:{field:"amount",operator:"gte",value:100},effect:"warning",message:"Review this large entry"}],
});
const legacyUpgradeFixture=AppSpecSchema.parse({
  schemaVersion:2,name:"Sample count",description:"Count observations and track people",category:"Utilities",permissions:[],
  collections:[{id:"players",label:"People",fields:[
    {key:"name",label:"Name",type:"text"},{key:"fouls",label:"Count",type:"number"},
  ]}],
  rules:[{id:"count_warning",event:"record.updated",collectionId:"players",when:{field:"fouls",operator:"gte",value:5},effect:"warning",message:"Threshold reached"}],
  screens:[
    {id:"home",title:"Observations",blocks:[
      {id:"count",type:"counter",label:"Samples",initial:0},
      {id:"timer",type:"timer",label:"Session",duration:600},
    ]},
    {id:"people",title:"People",blocks:[
      {id:"people_list",type:"collectionList",label:"People",collectionId:"players"},
      {id:"people_form",type:"recordForm",label:"Person",collectionId:"players"},
    ]},
  ],
});
const legacyCourtFixture=AppSpecSchema.parse({
  schemaVersion:1,name:"Court Ledger",description:"Track the live score and game time",category:"Work",permissions:[],
  screens:[{id:"scoreboard",title:"Scoreboard",blocks:[
    {id:"team_a_points",type:"counter",label:"Team A",initial:0},
    {id:"team_b_points",type:"counter",label:"Team B",initial:0},
    {id:"game_clock",type:"timer",label:"Game clock",duration:2400},
  ]}],
});
test("glasses system clicks dispatch through the authenticated action route and persist across reload without cross-user access",async()=>{
  const owner=`hud-route-${randomUUID()}`;
  const app=await createOwnedApp(legacyCourtFixture,owner,"Disposable HUD route fixture");
  let records=initializeRecords(legacyCourtFixture);
  try {
    const controller=createHudController({spec:()=>legacyCourtFixture,records:()=>records,changed:()=>{},exit:()=>{},
      execute:async action=>{
        const response=await postComposeAs(owner,action,`/apps/${app.id}/action`);
        assert.equal(response.status,200);records=(response.data as any).records;
      }});
    await controller.event({sysEvent:{eventSource:2}});
    assert.equal(records.team_a_points,1);
    assert.match(controller.view().text,/Team A: 1/);
    const saved=await ownedApp(app.id,owner);assert.equal((saved.records as any).team_a_points,1);
    const denied=await postComposeAs(`${owner}-other`,{blockId:"team_a_points",action:"increment"},`/apps/${app.id}/action`);
    assert.equal(denied.status,404);
    assert.equal(((await ownedApp(app.id,owner)).records as any).team_a_points,1);
  } finally {await db.delete(manifestApps).where(eq(manifestApps.id,app.id));}
});
async function postComposeAs(ownerId:string,body:unknown,path="/compose",router=manifestRouter,method="POST") {
  const serverApp=express();
  serverApp.use(express.json());
  serverApp.use((req,_res,next)=>{
    const auth=Object.assign(()=>({userId:ownerId,tokenType:"session_token"}),{
      [Symbol.for("@clerk/express.auth")]:true,
    });
    Object.defineProperty(req,"auth",{value:auth,configurable:true});
    next();
  });
  serverApp.use(router);
  serverApp.use((error:unknown,_req:Request,res:Response,_next:NextFunction)=>{
    if(error instanceof HttpError) { res.status(error.status).json({error:error.message}); return; }
    res.status(500).json({error:"Test route failed."});
  });
  const server=serverApp.listen(0);
  try {
    const address=server.address() as AddressInfo;
    const response=await fetch(`http://127.0.0.1:${address.port}${path}`,{
      method,headers:{"content-type":"application/json"},...(method==="GET"?{}:{body:JSON.stringify(body)}),
    });
    return {status:response.status,data:await response.json() as {kind?:string;status?:string;confirmationToken?:string;message?:string;questions?:string[];app?:any;error?:string}};
  } finally {
    await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
}

const dateFixture=AppSpecSchema.parse({
  schemaVersion:2,name:"Dated records",description:"Search saved work and keep completion history",category:"Work",permissions:[],timeZone:"America/New_York",
  collections:[
    {id:"tasks",label:"Tasks",fields:[{key:"name",label:"Name",type:"text"},{key:"due",label:"Due",type:"date"},{key:"status",label:"Status",type:"enum",options:[{value:"open",label:"To do"},{value:"done",label:"Completed"}]}]},
    {id:"history",label:"History",fields:[{key:"name",label:"Name",type:"text"},{key:"completed",label:"Completed",type:"date"}]},
  ],
  screens:[{id:"tasks_screen",title:"Work",blocks:[{id:"tasks_list",type:"collectionList",label:"Tasks",collectionId:"tasks",searchable:true,sort:{field:"due",direction:"asc"},pageSize:5},{id:"tasks_form",type:"recordForm",label:"Add task",collectionId:"tasks"}]},
    {id:"history_screen",title:"History",blocks:[{id:"history_list",type:"collectionList",label:"History",collectionId:"history"},{id:"history_form",type:"recordForm",label:"Add history",collectionId:"history"}]}],
  rules:[{id:"save_done",event:"record.updated",collectionId:"tasks",when:{field:"status",operator:"eq",value:"done"},effect:"createRecord",targetCollection:"history",values:{name:{source:"event",field:"name"},completed:{source:"today"}}}],
});
test("date/search/event data persists through edit and rollback; exported runtime executes with parity and official pack",async()=>{
  const app=await createOwnedApp(dateFixture,owner,"Date and query export fixture"),now=Date.parse("2026-11-28T17:00:00Z");
  try{
    let records=applyAction(dateFixture,app.records,{action:"recordCreate",collectionId:"tasks",values:{name:"Review inventory",due:"2026-11-27",status:"open"}},now);
    const id=records.__manifestCollections.tasks[0].id;
    records=applyAction(dateFixture,records,{action:"query",blockId:"tasks_list",query:{text:"inventory",filters:[{field:"due",operator:"overdue"}]}},now);
    records=applyAction(dateFixture,records,{action:"recordUpdate",collectionId:"tasks",recordId:id,values:{status:"done"}},now);
    await db.update(manifestApps).set({records}).where(eq(manifestApps.id,app.id));
    const original=await ownedApp(app.id,owner);
    const edited=await newVersion(original,{...dateFixture,description:"Revised dated records"},"Description edit");
    assert.deepEqual(edited.records,records);
    const rolled=await newVersion(edited,dateFixture,"Rollback");
    assert.deepEqual(rolled.records,records);
    assert.equal(queryCollection(dateFixture,rolled.records,dateFixture.screens[0]!.blocks[0]!,now).total,1);
    const release=await buildRelease(rolled);
    assert.equal(release.packaged,true);
    const cached=downloadCache.get(release.sourceUrl.split("/").at(-2)!)!;
    const zip=unzipSync(await readFile(cached.source));
    assert.ok(zip["src/collection-query.ts"]);
    assert.ok(strFromU8(zip["src/main.ts"]!).includes("createQueryControls"));
    const compiled=await build({entryPoints:[join(dirname(cached.source),"source/src/runtime.ts")],bundle:true,format:"esm",platform:"node",write:false,nodePaths:[join(process.cwd(),"node_modules"),join(process.cwd(),"../../lib/manifest-runtime/node_modules")]});
    const exported=await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0]!.contents).toString("base64")}`);
    const definition=exported.AppSpecSchema.parse(JSON.parse(strFromU8(zip["definition.json"]!)));
    assert.deepEqual(exported.queryCollection(definition,records,definition.screens[0].blocks[0],now),queryCollection(dateFixture,records,dateFixture.screens[0]!.blocks[0]!,now));
    const undone=exported.applyAction(definition,records,{action:"undo"},now);
    assert.equal(undone.__manifestCollections.tasks[0].status,"open");
    assert.equal(undone.__manifestCollections.history.length,0);
    assert.deepEqual(undone,applyAction(dateFixture,records,{action:"undo"},now));
    const readPlan={status:"ready",message:"Review query",steps:[{kind:"read",label:"Read tasks",blockId:definition.screens[0].blocks[0].id}]};
    const localCommand=executeRuntimeCommand(dateFixture,records,dateFixture.screens[0]!.id,readPlan,"parity-read-1",true,"standalone");
    const exportCommand=exported.executeRuntimeCommand(definition,records,definition.screens[0].id,readPlan,"parity-read-1",true,"standalone");
    assert.deepEqual(exportCommand,localCommand,"runtime command execution/query summaries have exact standalone parity");
    assert.ok(zip["src/voice-service.ts"]&&zip["src/runtime-command.ts"]&&zip["VOICE.md"]);
    const numericSpec=AppSpecSchema.parse({schemaVersion:2,name:"Portable quantities",description:"Generic arithmetic export parity",category:"Work",permissions:[],
      collections:[{id:"supplies",label:"Supplies",fields:[{key:"name",label:"Name",type:"text"},{key:"amount",label:"Amount",type:"number"},{key:"minimum",label:"Minimum",type:"number"}],
        predicates:[{id:"needs_more",label:"Needs more",condition:{field:"amount",operator:"lte",valueField:"minimum"}}]}],
      screens:[{id:"overview",title:"Overview",blocks:[{id:"supply_list",label:"Supplies",type:"collectionList",collectionId:"supplies",predicateId:"needs_more"},
        {id:"low_count",label:"Needs more",type:"aggregate",aggregate:"count",collectionId:"supplies",predicateId:"needs_more"}]}]});
    const numericRecords=applyAction(numericSpec,{}, {action:"recordCreate",collectionId:"supplies",values:{name:"Fixture",amount:20,minimum:5}});
    const arithmeticPlan={status:"ready",message:"Review",steps:[
      {kind:"action",label:"Adjust",action:{action:"recordAdjust",collectionId:"supplies",recordId:numericRecords.__manifestCollections.supplies[0].id,match:{name:"Fixture"},adjustments:{amount:-17}}},
      {kind:"action",label:"Query",action:{action:"query",blockId:"supply_list",query:{replaceFilters:true,filters:[{field:"amount",operator:"lte",valueField:"minimum"}]}}},
      {kind:"read",label:"Read",blockId:"supply_list"}]};
    assert.deepEqual(exported.executeRuntimeCommand(numericSpec,numericRecords,"overview",arithmeticPlan,"relative-export-parity",true,"standalone"),
      executeRuntimeCommand(numericSpec,numericRecords,"overview",arithmeticPlan,"relative-export-parity",true,"standalone"));
    process.stdout.write(`Date/search/event export officially packaged: ${cached.ehpk}\n`);
  }finally{await db.delete(manifestApps).where(eq(manifestApps.id,app.id));}
});
test("persistent creation, ownership, edits, rollback and official release",async()=>{
  const app=await createOwnedApp(fixture,owner,"Automated verification fixture");
  try {
    await assert.rejects(ownedApp(app.id,"unrelated"),/not found/);
    const records=applyAction(fixture,app.records,{blockId:"count",action:"increment"});
    await db.update(manifestApps).set({records}).where(eq(manifestApps.id,app.id));
    const original=await ownedApp(app.id,owner);
    const edited=await newVersion(original,{...fixture,name:"Edited samples"},"Edit verification");
    assert.equal(edited.version,2);
    assert.equal(edited.records.count,1);
    await assert.rejects(newVersion(original,fixture,"Stale edit"),/changed in another session/);
    const rolled=await newVersion(edited,fixture,"Rollback verification");
    assert.equal(rolled.version,3);assert.equal(rolled.records.count,1);
    const versions=await db.select().from(manifestVersions).where(eq(manifestVersions.appId,app.id));
    assert.equal(versions.length,3);
    assert.equal("ownerId" in appView(rolled),false);
    assert.equal("shareToken" in appView(rolled),false);
    const release=await buildRelease(rolled);
    assert.equal(release.packaged,true,release.report.checks.at(-1)?.detail);
    assert.deepEqual(release.releaseStages,{packageReady:true,betaTested:false,approvedForPublication:false});
    const key=release.sourceUrl.split("/").at(-2)!;
    const cached=downloadCache.get(key)!;
    const zip=unzipSync(await readFile(cached.source));
    for(const file of ["app.json","app-listing.json","STORE-DESCRIPTION.md","definition.json","src/main.ts","src/runtime.ts","public/icon.png","README.md","PRIVACY.md","RELEASE-NOTES.md","TEST-REPORT.json","previews/home.png","dist/main.js"])
      assert.ok(zip[file],`Missing export file ${file}`);
    const spec=JSON.parse(strFromU8(zip["definition.json"]!));
    assert.equal("records" in spec,false);
    assert.equal("ownerId" in spec,false);
    assert.equal(JSON.parse(strFromU8(zip["app.json"]!)).edition,"202601");
    const listing=JSON.parse(strFromU8(zip["app-listing.json"]!));
    assert.ok(listing.name.length<=20&&listing.tagline.length<=50&&listing.description.length<=2000);
    assert.equal(listing.taglineNeedsOwnerReview,true);
    const icon=await sharp(Buffer.from(zip["public/icon.png"]!)).raw().toBuffer({resolveWithObject:true});
    assert.equal(icon.info.width,24);assert.equal(icon.info.height,24);
    const groups=new Set<string>();
    for(let y=0;y<24;y+=2)for(let x=0;x<24;x+=2){
      const pixel=(py:number,px:number)=>Array.from(icon.data.subarray((py*24+px)*4,(py*24+px)*4+4)).join(",");
      const values=[pixel(y,x),pixel(y,x+1),pixel(y+1,x),pixel(y+1,x+1)];
      assert.ok(values.every(value=>value===values[0]),"Icon pixels must form aligned 2x2 groups");
      groups.add(values[0]!);
    }
    assert.deepEqual([...groups].sort(),["0,0,0,0","244,244,244,255"]);
    const runtimeSource=strFromU8(zip["src/runtime.ts"]!);
    for(const capability of ["__manifestCollections","activeWarnings","migrateRecords","recordCreate"])
      assert.ok(runtimeSource.includes(capability),`Standalone runtime source is missing ${capability}`);
    assert.equal(release.report.hardwareVerified,false);
    assert.equal(release.report.simulatorVerified,false);
    const copy=await createOwnedApp(fixture,owner,"Duplication test");
    assert.equal(copy.records.count,0);
    assert.deepEqual(copy.permissions,[]);
    await db.delete(manifestApps).where(eq(manifestApps.id,copy.id));
    const dependent=await newVersion(rolled,{...fixture,permissions:["calendar.read"]},"Integration requirement test");
    await assert.rejects(buildRelease(dependent),/standalone Calendar/);
    // A path to the representative export is printed, never credentials or app records.
    process.stdout.write(`Representative source archive: ${cached.source}\n`);
  } finally { await db.delete(manifestApps).where(eq(manifestApps.id,app.id)); }
});
test("collection data persists through a conversational definition edit",async()=>{
  const app=await createOwnedApp(genericFixture,owner,"Collection migration integration fixture");
  try {
    let records=applyAction(genericFixture,app.records,{collectionId:"groups",action:"recordCreate",values:{name:"North"}});
    const group=records.__manifestCollections.groups[0];
    records=applyAction(genericFixture,records,{collectionId:"entries",action:"recordCreate",values:{name:"Sample",amount:9,group_id:group.id}});
    await db.update(manifestApps).set({records}).where(eq(manifestApps.id,app.id));
    const current=await ownedApp(app.id,owner);
    const edited=AppSpecSchema.parse({...genericFixture,name:"Renamed activity log",collections:genericFixture.collections?.map(c=>c.id==="entries"?{...c,fields:[...c.fields,{key:"note",label:"Note",type:"text"}]}:c)});
    const next=await newVersion(current,edited,"Add an optional note");
    assert.equal(next.records.__manifestCollections.groups[0].name,"North");
    assert.equal(next.records.__manifestCollections.entries[0].amount,9);
    assert.equal(next.records.__manifestCollections.entries[0].group_id,group.id);
    assert.equal(next.records.__manifestCollections.entries[0].id,records.__manifestCollections.entries[0].id);
    assert.equal(canUndo(next.records),true);
    const rolled=await newVersion(next,genericFixture,"Restore previous layout");
    assert.equal(rolled.records.__manifestCollections.entries[0].id,records.__manifestCollections.entries[0].id);
    assert.equal(rolled.records.__manifestCollections.entries[0].amount,9);
    const release=await buildRelease(rolled);
    assert.equal(release.packaged,true,release.report.checks.at(-1)?.detail);
    assert.deepEqual(release.releaseStages,{packageReady:true,betaTested:false,approvedForPublication:false});
    const key=release.sourceUrl.split("/").at(-2)!;
    const zip=unzipSync(await readFile(downloadCache.get(key)!.source));
    const standalone=strFromU8(zip["dist/main.js"]!);
    for(const capability of ["__manifestCollections","recordCreate","Undo last action","Review this large entry"])
      assert.ok(standalone.includes(capability),`Compiled generic standalone app is missing ${capability}`);
  } finally { await db.delete(manifestApps).where(eq(manifestApps.id,app.id)); }
});
test("owner-scoped Studio edit upgrades a saved legacy app and reloads canonical context for follow-ups",async()=>{
  const app=await createOwnedApp(fixture,owner,"Legacy Studio app",[
    {role:"user",content:"Create a sample counter"},
    {role:"assistant",content:"Your sample counter is ready."},
  ]);
  try {
    const initial=await ownedApp(app.id,owner);
    const records=applyAction(fixture,initial.records,{blockId:"count",action:"increment"});
    await db.update(manifestApps).set({records}).where(eq(manifestApps.id,app.id));
    let firstContext:typeof app|undefined;
    let preservedAction=false;
    const firstGenerator:typeof generateApp=async(_prompt,previous)=>{
      assert.ok(previous);
      firstContext=previous;
      // Simulate a valid runtime action arriving while the model is generating.
      const concurrentRecords=applyAction(fixture,previous.records,{blockId:"count",action:"increment"});
      await db.update(manifestApps).set({records:concurrentRecords}).where(eq(manifestApps.id,app.id));
      preservedAction=true;
      return {kind:"app",message:"Added people records and a warning.",spec:legacyUpgradeFixture,questions:undefined};
    };
    const first=await editOwnedApp(owner,app.id,"Add a related people list and a threshold warning.",firstGenerator);
    assert.equal(first.kind,"edited");
    assert.ok(preservedAction);
    assert.equal(firstContext?.version,1);
    assert.equal(firstContext?.spec.schemaVersion,1);
    assert.deepEqual(firstContext?.conversation[0],{role:"user",content:"Create a sample counter"});
    const reloaded=await ownedApp(app.id,owner);
    assert.equal(reloaded.version,2);
    assert.equal(reloaded.spec.schemaVersion,2);
    assert.equal(reloaded.records.count,2,"a concurrent runtime action must not be overwritten by the edit");
    const reloadedSpec=AppSpecSchema.parse(reloaded.spec);
    assert.deepEqual(reloadedSpec.screens.slice(0,1).map(screen=>screen.id),["home"]);
    assert.deepEqual(reloadedSpec.screens[0]?.blocks.slice(0,1).map(block=>block.id),["count"]);
    const context=buildEditContext(reloaded);
    assert.equal(context.modelContext.currentSchemaVersion,2);
    assert.deepEqual(context.modelContext.stableIdentifiers.screens,["home","people"]);
    assert.ok(context.modelContext.capabilities.includes("bounded action history and undo"));
    assert.equal("records" in context.modelContext,false);
    assert.equal("ownerId" in context.modelContext,false);
    assert.equal("id" in context.modelContext,false,"internal app ID stays server-side");

    let followupContext:typeof app|undefined;
    const followupGenerator:typeof generateApp=async(_prompt,previous)=>{
      assert.ok(previous);
      followupContext=previous;
      return {kind:"app",message:"Updated the app description.",spec:{...legacyUpgradeFixture,description:"Count observations, track people and sessions."},questions:undefined};
    };
    const clarification=[
      {role:"assistant" as const,content:"Which sessions should be timed?"},
      {role:"user" as const,content:"The ones I start in the field."},
    ];
    const followup=await editOwnedApp(owner,app.id,"Clarify that sessions can be timed.",followupGenerator,clarification);
    assert.equal(followup.kind,"edited");
    assert.equal(followupContext?.version,2);
    assert.equal(followupContext?.spec.schemaVersion,2);
    assert.ok(followupContext?.conversation.some(message=>message.content==="Add a related people list and a threshold warning."));
    assert.ok(followupContext?.conversation.some(message=>message.content==="The ones I start in the field."));
    const afterFollowup=await ownedApp(app.id,owner);
    assert.equal(afterFollowup.version,3);
    assert.equal(afterFollowup.records.count,2);
    assert.ok(afterFollowup.conversation.some(message=>message.content==="The ones I start in the field."));
    assert.deepEqual(AppSpecSchema.parse(afterFollowup.spec).screens[0]?.blocks.slice(0,2).map(block=>block.id),["count","timer"]);

    let wrongOwnerGeneratorCalled=false;
    await assert.rejects(editOwnedApp("unrelated_user",app.id,"Change it",async()=> {
      wrongOwnerGeneratorCalled=true;
      return {kind:"app",message:"Should not run",spec:legacyUpgradeFixture,questions:undefined};
    }),/App not found/);
    assert.equal(wrongOwnerGeneratorCalled,false);
    assert.equal((await ownedApp(app.id,owner)).version,3);
  } finally { await db.delete(manifestApps).where(eq(manifestApps.id,app.id)); }
});
test("edit context retrieval failures are recoverable and stable identifiers are enforced",async()=>{
  await assert.rejects(
    loadOwnedEditContext("unavailable_app",owner,async()=>{throw new Error("database unavailable");}),
    (error:any)=>error.status===503&&/latest saved app context/.test(error.message)&&/wasn't changed/.test(error.message),
  );
  const droppedBlock=AppSpecSchema.parse({...fixture,screens:[{id:"home",title:"Observations",blocks:[{id:"note",type:"text",label:"Note",text:"Changed"}]}]});
  assert.match(editPreservationErrors(fixture,droppedBlock).join(" "),/count/);
  assert.deepEqual(editPreservationErrors(fixture,legacyUpgradeFixture),[]);
  const unreachable=AppSpecSchema.parse({...legacyUpgradeFixture,screens:[legacyUpgradeFixture.screens[0]]});
  assert.match(editPreservationErrors(fixture,unreachable).join(" "),/recordForm/);
  assert.match(editPreservationErrors(fixture,unreachable).join(" "),/collectionList/);
  const context=buildEditContext({
    id:"private-id",ownerId:owner,version:1,spec:fixture,conversation:[],
  } as unknown as Parameters<typeof buildEditContext>[0]);
  assert.equal(context.modelContext.currentSchemaVersion,1);
  assert.equal("records" in context.modelContext,false);
});
test("authenticated Studio compose route resolves edits by server owner and rejects cross-user app IDs",async()=>{
  const app=await createOwnedApp(fixture,owner,"Authenticated route fixture");
  try {
    const response=await postComposeAs("different_owner",{
      appId:app.id,prompt:"Add a persistent player list.",messages:[{role:"assistant",content:"Please provide the app JSON."}],
    });
    assert.equal(response.status,404);
    const unchanged=await ownedApp(app.id,owner);
    assert.equal(unchanged.version,1);
    assert.equal(unchanged.records.count,0);
  } finally { await db.delete(manifestApps).where(eq(manifestApps.id,app.id)); }
});
test("failed and unsafe edits leave the saved definition, records and versions untouched",async()=>{
  const app=await createOwnedApp(fixture,owner,"Safety fixture");
  try {
    await assert.rejects(editOwnedApp(owner,app.id,"Add history",async()=>({
      kind:"clarification",message:"Please provide the current app JSON and collection IDs.",
      questions:["What are the field keys?"],spec:undefined,
    })),/don't need to provide technical app details/);
    const replacement=AppSpecSchema.parse({...legacyUpgradeFixture,
      screens:legacyUpgradeFixture.screens.map(screen=>({...screen,blocks:screen.blocks.map(block=>block.id==="count"?{...block,id:"new_counter"}:block)})),
    });
    await assert.rejects(editOwnedApp(owner,app.id,"Add history",async()=>({
      kind:"app",message:"Replaced the tool.",spec:replacement,questions:undefined,
    })),/did not preserve your existing app safely/);
    await assert.rejects(editOwnedApp(owner,app.id,"Add history",async()=>{
      const current=await ownedApp(app.id,owner);
      await newVersion(current,{...fixture,name:"Concurrent change"},"Another tab changed the app");
      return {kind:"app",message:"Added records",spec:legacyUpgradeFixture,questions:undefined};
    }),/changed in another session/);
    const untouched=await ownedApp(app.id,owner);
    assert.equal(untouched.version,2,"only the concurrent authorized definition should have committed");
    assert.equal(untouched.name,"Concurrent change");
    assert.equal(untouched.records.count,0);
    assert.equal(untouched.conversation.length,0);
    const versions=await db.select().from(manifestVersions).where(eq(manifestVersions.appId,app.id));
    assert.equal(versions.length,2);
    await db.update(manifestApps).set({spec:{schemaVersion:999}}).where(eq(manifestApps.id,app.id));
    let called=false;
    await assert.rejects(editOwnedApp(owner,app.id,"Add history",async()=>{
      called=true;
      return {kind:"app",message:"Unreachable",spec:legacyUpgradeFixture,questions:undefined};
    }),/cannot be loaded safely/);
    assert.equal(called,false,"invalid persisted context must fail before calling the model");
  } finally { await db.delete(manifestApps).where(eq(manifestApps.id,app.id)); }
});
test("separate apps keep same-named collections and records isolated",async()=>{
  const first=await createOwnedApp(genericFixture,owner,"First isolated app");
  const second=await createOwnedApp(genericFixture,owner,"Second isolated app");
  try {
    const updated=applyAction(genericFixture,first.records,{collectionId:"entries",action:"recordCreate",values:{name:"Private row",amount:3}});
    await db.update(manifestApps).set({records:updated}).where(eq(manifestApps.id,first.id));
    const persistedFirst=await ownedApp(first.id,owner);
    const persistedSecond=await ownedApp(second.id,owner);
    assert.equal(persistedFirst.records.__manifestCollections.entries.length,1);
    assert.deepEqual(persistedSecond.records.__manifestCollections.entries,[]);
  } finally { await db.delete(manifestApps).where(eq(manifestApps.id,first.id));await db.delete(manifestApps).where(eq(manifestApps.id,second.id)); }
});
test("real authenticated Studio route edits a persisted legacy Court Ledger and reloads for a follow-up",{
  skip:process.env.RUN_LIVE_INTEGRATION_TESTS!=="1",timeout:300000,
},async()=>{
  const liveOwner=`live_edit_${randomUUID()}`;
  const app=await createOwnedApp(legacyCourtFixture,liveOwner,"Persisted legacy Court Ledger",[
    {role:"user",content:"Create a scoreboard for two teams."},
    {role:"assistant",content:"The scoreboard is ready."},
  ]);
  try {
    let records=app.records;
    for(let i=0;i<5;i++)records=applyAction(legacyCourtFixture,records,{blockId:"team_a_points",action:"increment"},1000+i);
    records=applyAction(legacyCourtFixture,records,{blockId:"team_b_points",action:"increment"},1006);
    records=applyAction(legacyCourtFixture,records,{blockId:"game_clock",action:"start"},1007);
    await db.update(manifestApps).set({records}).where(eq(manifestApps.id,app.id));
    const editPrompt="Add persistent completed-game records, individual player foul tracking, automatic five-foul on-screen warnings, undo functionality, scoring rates per minute and historical win percentages. Preserve all existing data and functionality.";
    const first=await postComposeAs(liveOwner,{appId:app.id,prompt:editPrompt});
    assert.equal(first.status,200,JSON.stringify(first.data));
    assert.equal(first.data.kind,"edited",JSON.stringify(first.data));
    const reloaded=await ownedApp(app.id,liveOwner);
    const spec=AppSpecSchema.parse(reloaded.spec);
    assert.equal(spec.schemaVersion,2);
    assert.deepEqual(spec.screens[0]?.id,"scoreboard");
    assert.deepEqual(spec.screens[0]?.blocks.slice(0,3).map(block=>block.id),["team_a_points","team_b_points","game_clock"]);
    assert.equal(reloaded.records.team_a_points,5);
    assert.equal(reloaded.records.team_b_points,1);
    assert.equal(reloaded.records.game_clock.startedAt,1007);
    assert.ok(spec.collections?.length);
    assert.ok(spec.collections?.some(collection=>collection.fields.some(field=>/foul/i.test(field.key))));
    assert.ok(spec.screens.flatMap(screen=>screen.blocks).some(block=>block.type==="calculation"&&block.operation==="rate_per_minute"));
    assert.ok(spec.screens.flatMap(screen=>screen.blocks).some(block=>block.type==="aggregate"&&block.aggregate==="percent"));
    assert.ok(spec.screens.flatMap(screen=>screen.blocks).some(block=>block.type==="collectionList"));
    assert.ok(spec.screens.flatMap(screen=>screen.blocks).some(block=>block.type==="recordForm"));
    assert.ok(spec.rules?.some(rule=>rule.event==="record.updated"&&rule.when?.operator==="gte"&&rule.when.value===5&&rule.effect==="warning"));
    assert.ok(canUndo(reloaded.records));

    const followup=await postComposeAs(liveOwner,{
      appId:app.id,prompt:"Update the description to say that the app keeps a season game history. Preserve all existing records and identifiers.",
      messages:[{role:"assistant",content:"Please send your current app JSON and collection IDs."}],
    });
    assert.equal(followup.status,200,JSON.stringify(followup.data));
    assert.equal(followup.data.kind,"edited",JSON.stringify(followup.data));
    const afterFollowup=await ownedApp(app.id,liveOwner);
    assert.equal(afterFollowup.version,3);
    assert.equal(afterFollowup.records.team_a_points,5);
    assert.equal(afterFollowup.records.team_b_points,1);
    assert.ok(afterFollowup.conversation.some(message=>message.content===editPrompt));
    assert.ok(afterFollowup.spec.screens.some((screen:any)=>screen.id==="scoreboard"));
  } finally { await db.delete(manifestApps).where(eq(manifestApps.id,app.id)); }
});
test("real model edits a persisted unrelated legacy sample tool without requesting internal details",{
  skip:process.env.RUN_LIVE_INTEGRATION_TESTS!=="1",timeout:180000,
},async()=>{
  const app=await createOwnedApp(fixture,owner,"Non-basketball legacy edit");
  try {
    await db.update(manifestApps).set({records:{count:8}}).where(eq(manifestApps.id,app.id));
    const response=await postComposeAs(owner,{
      appId:app.id,
      prompt:"Keep my sample counter and add a persistent collection for kiln batches with a batch label, grams of glaze and completion checkbox. Add a companion form, list and total glaze aggregate on new screens. Preserve existing data.",
    });
    assert.equal(response.status,200,JSON.stringify(response.data));
    assert.equal(response.data.kind,"edited",JSON.stringify(response.data));
    const current=await ownedApp(app.id,owner);
    assert.equal(current.records.count,8);
    assert.equal(current.spec.schemaVersion,2);
    assert.ok(current.spec.collections?.length);
    assert.ok(current.spec.screens.some((screen:any)=>screen.blocks.some((block:any)=>block.type==="aggregate")));
    assert.ok(current.spec.screens.some((screen:any)=>screen.blocks.some((block:any)=>block.id==="count")));
  } finally { await db.delete(manifestApps).where(eq(manifestApps.id,app.id)); }
});
test("novel prompts generate schema-valid definitions through the real LLM",{
  skip:process.env.RUN_LIVE_INTEGRATION_TESTS!=="1",timeout:300000,
},async()=>{
  for(const {prompt,needsCollections} of [
    {prompt:"Make a tide pool survey tool: count observed crabs with a step of 1, a 3 minute observation timer, and a separate checklist for measuring salinity and recording the tide. Keep it offline.",needsCollections:false},
    {prompt:"I run a community kiln. Make a pottery glaze batch calculator: companion numeric fields for base powder grams and pigment grams, and a sum showing total grams, on a second screen. Include a loading safety checklist.",needsCollections:false},
    {prompt:"Build a generic basketball scorekeeping app: store completed games and per-team results, calculate historical win percentage by team, track fouls on each player, and show a foreground warning when an updated player reaches five fouls. Include an undo action.",needsCollections:true},
    {prompt:"Create an inventory manager with a persistent item collection, supplier relationship, quantity editing, low-stock warning rule, total units aggregate, list and dynamic add/edit form.",needsCollections:true},
    {prompt:"Create a habit tracker with persistent daily completion records related to habit names, dynamic forms and lists, completion percentages grouped by habit, and a foreground reminder banner when a habit is marked complete.",needsCollections:true},
  ]) {
    const result=await generateApp(prompt);
    assert.equal(result.kind,"app");
    assert.ok(result.spec);
    assert.equal(validateDefinition(result.spec).valid,true);
    if(needsCollections) assert.ok(result.spec.collections?.length,"Novel record-tracking prompt should use generic persistent collections");
  }
});
test("real Studio creation and follow-up edits support novel contact, inventory and task date queries",{
  skip:process.env.RUN_LIVE_INTEGRATION_TESTS!=="1",timeout:300000,
},async()=>{
  for(const prompt of [
    "Create a contact follow-up manager for a community garden. Save each contact's name, next follow-up date and a stable selected relationship stage. Provide working search, structured filters, sorting and pagination. Include overdue and upcoming follow-up views using relative dates, never a hardcoded current date. Use America/New_York. No Calendar integration.",
    "Create a tool-shed inventory app. Save item names, quantity, next inspection date and a selected condition from fixed choices. Provide working search, structured filters, sorting and pagination, with overdue and upcoming inspection views using relative dates. Include add/edit forms and lists. Use Europe/London. Work offline without integrations.",
    "Create a volunteer task tracker. Save task titles, due dates and selected open/done status. Show searchable, sortable, paginated lists with structured overdue and upcoming filters using true relative dates. Automatically add a dated history record when a task is marked done, with one history record per task and undo. Include companion forms and lists for every collection. Use America/Los_Angeles. No external integrations.",
  ]){
    const response=await postComposeAs(owner,{prompt});
    assert.equal(response.status,200,JSON.stringify(response.data));
    assert.ok(response.data.app?.id,JSON.stringify(response.data));
    const app=await ownedApp(response.data.app.id,owner);
    try{
      const spec=AppSpecSchema.parse(app.spec),blocks=spec.screens.flatMap(screen=>screen.blocks);
      assert.equal(validateDefinition(spec).valid,true);
      const collection=spec.collections?.find(item=>item.fields.some(field=>field.type==="date"))!;
      assert.ok(collection,"A real typed date field must be generated");
      assert.ok(collection.fields.some(field=>field.type==="enum"),"Finite choices must be stable enums");
      const browser=blocks.find(block=>block.collectionId===collection.id&&block.type==="collectionList"&&block.searchable)!;
      assert.ok(browser,"Search controls must be emitted");
      const conditions=blocks.flatMap(block=>[...(block.filters??[]),...(block.filter?[block.filter]:[])]);
      assert.ok(conditions.some(condition=>condition.operator==="overdue"),"Must use relative overdue filter");
      assert.ok(conditions.some(condition=>condition.operator==="upcoming"),"Must use relative upcoming filter");
      const values=Object.fromEntries(collection.fields.filter(field=>field.type!=="relation").map(field=>[field.key,field.type==="date"?"2020-01-01":field.type==="datetime"?"2020-01-01T12:00:00Z":field.type==="enum"?field.options![0]!.value:field.type==="number"?3:field.type==="boolean"?false:"Verification item"]));
      let records=applyAction(spec,app.records,{action:"recordCreate",collectionId:collection.id,values});
      const id=records.__manifestCollections[collection.id][0].id;
      records=applyAction(spec,records,{action:"query",blockId:browser.id,query:{text:"Verification",sort:{field:collection.fields[0]!.key,direction:"asc"},pageSize:5}});
      await db.update(manifestApps).set({records}).where(eq(manifestApps.id,app.id));
      const edited=await postComposeAs(owner,{appId:app.id,prompt:"Add an optional note text field to the main dated collection and its existing form. Preserve every existing field, choice, rule, query control and saved record. Do not change the current date."});
      assert.equal(edited.status,200,JSON.stringify(edited.data));assert.equal(edited.data.kind,"edited",JSON.stringify(edited.data));
      const reloaded=await ownedApp(app.id,owner),next=AppSpecSchema.parse(reloaded.spec);
      assert.equal(reloaded.records.__manifestCollections[collection.id][0].id,id);
      for(const [key,value]of Object.entries(values))assert.deepEqual(reloaded.records.__manifestCollections[collection.id][0][key],value);
      assert.equal(reloaded.records.__manifestQueries[browser.id].text,"Verification");
      assert.ok((next.collections?.find(item=>item.id===collection.id)?.fields.length??0)>collection.fields.length);
      if(/volunteer task/.test(prompt)){
        assert.ok(next.rules?.some(rule=>rule.effect==="createRecord"),"Task completion must use a real event-driven history rule");
        const release=await buildRelease(reloaded);assert.equal(release.packaged,true);
        process.stdout.write(`Real-model task app official package: ${downloadCache.get(release.sourceUrl.split("/").at(-2)!)!.ehpk}\n`);
      }
      process.stdout.write(`Real-model dated app created, saved, edited and reloaded: ${spec.name}\n`);
    }finally{await db.delete(manifestApps).where(eq(manifestApps.id,app.id));}
  }
});
test.after(async()=>{await pool.end();});
