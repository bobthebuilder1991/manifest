// Explicit live opt-in; creates/deletes only this run's disposable development apps.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {eq} from "drizzle-orm";
import {db,pool,manifestApps} from "@workspace/db";
import {AppSpecSchema,applyAction,queryCollection,getBlockValue,collectionBlockFilters,type AppSpec} from "@workspace/manifest-runtime";
import {PlanHostedRuntimeCommandResponse,ExecuteHostedRuntimeCommandResponse} from "@workspace/api-zod";
import {createOwnedApp,editOwnedApp,generateApp,ownedApp} from "./manifest-service";
import {planOwnedRuntime,executeOwnedRuntime} from "./runtime-command-service";
if(process.env.RUN_LIVE_SEMANTIC_TESTS!=="1"||process.env.NODE_ENV==="production")
  throw new Error("Development-only explicit live-provider opt-in required.");
if(process.env.THRESHOLD_CASES&&process.env.THRESHOLD_CASES!=="authoring")
  throw new Error("Unknown threshold case selection; no provider calls were started.");
const owner=`threshold-qa-${randomUUID()}`,created:string[]=[];
const checks:Array<{name:string;status:"pass"|"fail";detail?:string}>=[];
async function check(name:string,fn:()=>Promise<void>){
  if(process.env.THRESHOLD_CASES==="authoring"&&!/conversational legacy edit|Live authoring/.test(name))return;
  try{await fn();checks.push({name,status:"pass"});console.log(JSON.stringify({name,status:"pass",provider:"LIVE"}));}
  catch(error){const detail=error instanceof Error?error.message.slice(0,700):"Test failed";
    checks.push({name,status:"fail",detail});console.log(JSON.stringify({name,status:"fail",detail,provider:"LIVE"}));}
}
async function make(spec:AppSpec,state:Record<string,any>={}){
  const app=await createOwnedApp(spec,owner,"Disposable threshold acceptance");
  created.push(app.id);await reset(app.id,state);return app.id;
}
async function reset(id:string,state:Record<string,any>){
  assert.ok(created.includes(id));
  await db.update(manifestApps).set({records:structuredClone(state)}).where(eq(manifestApps.id,id));
}
async function run(id:string,command:string,screen="home"){
  const before=await ownedApp(id,owner);
  const plan=PlanHostedRuntimeCommandResponse.parse(await planOwnedRuntime(owner,id,command,screen));
  assert.equal(plan.status,"ready",`${plan.status}: ${plan.message} ${plan.question??""}`);
  assert.ok(plan.planToken);
  assert.deepEqual((await ownedApp(id,owner)).records.__manifestCollections,before.records.__manifestCollections);
  if(plan.requiresConfirmation)await assert.rejects(executeOwnedRuntime(owner,id,plan.planToken!,false),/Confirm/);
  const result=ExecuteHostedRuntimeCommandResponse.parse(await executeOwnedRuntime(owner,id,plan.planToken!,true));
  assert.ok(result.querySummaries.length,"A question must produce a factual executed read");
  assert.equal(result.message,result.querySummaries.join("\n\n"));
  assert.equal((await executeOwnedRuntime(owner,id,plan.planToken!,true)).message,"This command was already saved.");
  return {plan,result,records:(await ownedApp(id,owner)).records};
}
const stock=AppSpecSchema.parse({schemaVersion:2,name:"StockCheck",description:"Track product stock and reorder points",category:"Work",permissions:[],
  collections:[{id:"products",label:"Products",fields:[{key:"name",label:"Product",type:"text"},{key:"quantity",label:"Quantity",type:"number"},{key:"reorder_point",label:"Reorder point",type:"number"}]}],
  screens:[{id:"home",title:"Home",blocks:[{id:"products_list",type:"collectionList",label:"Products",collectionId:"products"},{id:"product_entry",type:"recordForm",label:"Add product",collectionId:"products"}]},
    {id:"restock",title:"Restock",blocks:[{id:"restock_list",label:"Out of stock",type:"collectionList",collectionId:"products",filter:{field:"quantity",operator:"lte",value:0}},
      {id:"out_count",label:"Out of stock",type:"aggregate",collectionId:"products",aggregate:"count",filter:{field:"quantity",operator:"lte",value:0}}]}]});
let initial=applyAction(stock,{}, {action:"recordCreate",collectionId:"products",values:{name:"Orange Juice",quantity:20,reorder_point:5}});
initial=applyAction(stock,initial,{action:"recordCreate",collectionId:"products",values:{name:"Water",quantity:50,reorder_point:10}});
initial=applyAction(stock,initial,{action:"recordCreate",collectionId:"products",values:{name:"Flour",quantity:8,reorder_point:12}});
try{
  const id=await make(stock,initial);
  await check("Original sale unchanged with legacy zero-only Restock view",async()=>{
    const {records,result}=await run(id,"We just sold 17 bottles of Orange Juice. Update my inventory and show me which products need restocking.");
    assert.equal(records.__manifestCollections.products[0].quantity,3);
    assert.match(result.message,/Orange Juice/);assert.match(result.message,/Flour/);
    assert.doesNotMatch(result.message,/Water/);
    assert.match(result.message,/each record's Reorder point/);
  });
  await check("Exact contextual found-case command answers from post-mutation state",async()=>{
    const {records,result}=await run(id,"Actually, we found another case with 12 bottles in it. Add those back and let me know if we're still running low");
    assert.equal(records.__manifestCollections.products[0].quantity,15);
    assert.match(result.message,/Found 1 matching record in Products/);assert.match(result.message,/Flour/);
    assert.doesNotMatch(result.message,/Orange Juice|Water/);
  });
  await check("Exact status-plus-navigation overrides wrong defaults without editing the app",async()=>{
    const before=await ownedApp(id,owner);
    const {records,result}=await run(id,"Are we running low on anything right now? Take me to the restock screen");
    assert.equal(result.finalScreenId,"restock");
    assert.match(result.message,/Flour/);assert.match(result.message,/Reorder point/);
    assert.doesNotMatch(result.message,/Orange Juice|Water/);
    const after=await ownedApp(id,owner);
    assert.deepEqual(after.spec,before.spec);
    assert.deepEqual(records.__manifestCollections,before.records.__manifestCollections);
    assert.equal(getBlockValue(stock.screens[1]!.blocks[1]!,records,Date.now(),stock),0,"Saved definition must not change silently");
  });
  await check("No matches gives an explicit threshold-grounded answer",async()=>{
    let above=initial;
    for(const row of initial.__manifestCollections.products)above=applyAction(stock,above,{action:"recordUpdate",collectionId:"products",recordId:row.id,values:{quantity:99}});
    await reset(id,above);
    const {result}=await run(id,"are we still short on anything? check everything, not just the last one","restock");
    assert.match(result.message,/No Products match Quantity .*each record's Reorder point/);
    assert.doesNotMatch(result.message,/Orange Juice|Water|Flour/);
  });
  await check("Explicit conversational legacy edit fixes saved list and count while preserving every record",async()=>{
    await reset(id,initial);
    const before=await ownedApp(id,owner);
    const result=await editOwnedApp(owner,id,"Fix the Restock screen: a product needs restocking when its quantity is at or below its own reorder point, not just at zero. Make its list, count and explanation agree. Keep all existing data and controls.");
    assert.equal(result.kind,"edited");
    const after=await ownedApp(id,owner),spec=AppSpecSchema.parse(after.spec);
    assert.deepEqual(after.records.__manifestCollections,before.records.__manifestCollections);
    const view=spec.screens.flatMap(s=>s.blocks).find(b=>b.id==="restock_list")!;
    const count=spec.screens.flatMap(s=>s.blocks).find(b=>b.id==="out_count")!;
    assert.ok(view.predicateId&&count.predicateId===view.predicateId);
    assert.equal(queryCollection(spec,after.records,view).total,1); // Flour 8/12, Orange Juice 20/5.
    assert.equal(getBlockValue(count,after.records,Date.now(),spec),1);
  });
  const service=AppSpecSchema.parse({schemaVersion:2,name:"Service queue",description:"Each job has its own allowed service time",category:"Work",permissions:[],
    collections:[{id:"jobs",label:"Jobs",fields:[{key:"name",label:"Job",type:"text"},{key:"elapsed",label:"Elapsed minutes",type:"number"},{key:"budget",label:"Time budget",type:"number"}]}],
    screens:[{id:"home",title:"Jobs",blocks:[{id:"entry",type:"recordForm",label:"Add job",collectionId:"jobs"}]},
      {id:"followup",title:"Follow up",blocks:[{id:"late",type:"collectionList",label:"Follow up",collectionId:"jobs",filter:{field:"elapsed",operator:"gt",value:0}}]}]});
  let jobs=applyAction(service,{}, {action:"recordCreate",collectionId:"jobs",values:{name:"Printer",elapsed:8,budget:5}});
  jobs=applyAction(service,jobs,{action:"recordCreate",collectionId:"jobs",values:{name:"Router",elapsed:10,budget:10}});
  jobs=applyAction(service,jobs,{action:"recordCreate",collectionId:"jobs",values:{name:"Tablet",elapsed:3,budget:12}});
  const jobsId=await make(service,jobs);
  await check("Unrelated service-time status uses per-job budgets, not zero, and excludes equality",async()=>{
    const {result}=await run(jobsId,"any jobs over their own time budget? chuck me into follow up");
    assert.equal(result.finalScreenId,"followup");
    assert.match(result.message,/Printer/);assert.doesNotMatch(result.message,/Router|Tablet/);
    assert.match(result.message,/greater than each record's Time budget/);
  });
  await check("Live authoring binds per-record threshold lists and counts consistently in a novel app",async()=>{
    const result=await generateApp("Build a lab buffer monitor. Save each solution's name, current millilitres and its own minimum millilitres. Show solutions at or below their individual minimum and a count using exactly that same condition. Positive amounts can still be low. Also let me enter and edit solutions. Keep everything offline.");
    assert.equal(result.kind,"app");
    const spec=AppSpecSchema.parse(result.spec);
    const collection=spec.collections?.find(c=>c.predicates?.some(p=>p.condition.valueField));
    assert.ok(collection,"Authoring must declare a reusable row-specific boundary");
    const predicate=collection.predicates!.find(p=>p.condition.valueField)!;
    assert.equal(predicate.condition.operator,"lte");
    const list=spec.screens.flatMap(s=>s.blocks).find(b=>b.type==="collectionList"&&b.collectionId===collection.id&&b.predicateId===predicate.id);
    const count=spec.screens.flatMap(s=>s.blocks).find(b=>b.type==="aggregate"&&b.aggregate==="count"&&b.collectionId===collection.id&&b.predicateId===predicate.id);
    assert.ok(list&&count);
    assert.deepEqual(collectionBlockFilters(spec,list),collectionBlockFilters(spec,count));
    let state:Record<string,any>={};
    for(const [name,measure,boundary] of [["Buffer A",8,12],["Buffer B",10,10],["Buffer C",20,5]] as const){
      const values:Record<string,string|number|boolean>={};
      for(const field of collection.fields)values[field.key]=field.key===predicate.condition.field?measure:field.key===predicate.condition.valueField?boundary:field.type==="number"?0:field.type==="text"?name:field.type==="boolean"?false:field.type==="enum"?field.options![0].value:"";
      state=applyAction(spec,state,{action:"recordCreate",collectionId:collection.id,values});
    }
    assert.equal(queryCollection(spec,state,list).total,2);
    assert.equal(getBlockValue(count,state,Date.now(),spec),2);
    await make(spec,state);
  });
}finally{
  for(const id of created)await db.delete(manifestApps).where(eq(manifestApps.id,id));
  await pool.end();
  const report={provider:"LIVE",generatedAt:new Date().toISOString(),disposableAppsRemoved:created.length,
    pass:checks.filter(c=>c.status==="pass").length,fail:checks.filter(c=>c.status==="fail").length,checks};
  const path=process.cwd()+"/../../generated-artifacts";
  const file=process.env.THRESHOLD_CASES==="authoring"?"threshold-authoring-acceptance-report.json":"threshold-acceptance-report.json";
  await mkdir(path,{recursive:true});await writeFile(path+"/"+file,JSON.stringify(report,null,2));
  console.log(JSON.stringify({pass:report.pass,fail:report.fail,report:"generated-artifacts/"+file}));
  if(report.fail)process.exitCode=1;
}
