// Opt-in semantic acceptance, against disposable development apps only.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {eq} from "drizzle-orm";
import {db,pool,manifestApps} from "@workspace/db";
import {AppSpecSchema,applyAction,validateDefinition,type AppSpec} from "@workspace/manifest-runtime";
import {PlanHostedRuntimeCommandResponse} from "@workspace/api-zod";
import {createOwnedApp,generateApp,editOwnedApp,ownedApp} from "./manifest-service";
import {planOwnedRuntime,executeOwnedRuntime} from "./runtime-command-service";
if(process.env.RUN_LIVE_SEMANTIC_TESTS!=="1"||process.env.NODE_ENV==="production")
  throw new Error("Development-only explicit live-provider opt-in required.");
const owner=`semantic-qa-${randomUUID()}`,created:string[]=[];
const checks:Array<{name:string;status:"pass"|"fail";detail?:string}>=[];
async function check(name:string,fn:()=>Promise<void>){
  try{await fn();checks.push({name,status:"pass"});console.log(JSON.stringify({name,status:"pass",provider:"LIVE"}));}
  catch(error){const detail=error instanceof Error?error.message.slice(0,500):"Test failed";
    checks.push({name,status:"fail",detail});console.log(JSON.stringify({name,status:"fail",detail,provider:"LIVE"}));}
}
async function newApp(spec:AppSpec,records:Record<string,any>={}){
  const app=await createOwnedApp(spec,owner,"Disposable semantic acceptance");
  created.push(app.id);
  if(Object.keys(records).length)await reset(app.id,records);
  return app.id;
}
async function reset(id:string,records:Record<string,any>){
  assert.ok(created.includes(id),"May only reset this run's disposable apps");
  await db.update(manifestApps).set({records:structuredClone(records)}).where(eq(manifestApps.id,id));
}
async function run(id:string,command:string,screen="home"){
  const before=(await ownedApp(id,owner)).records.__manifestCollections;
  const plan=PlanHostedRuntimeCommandResponse.parse(await planOwnedRuntime(owner,id,command,screen));
  assert.equal(plan.status,"ready",`Unexpected ${plan.status}: ${plan.message} ${plan.question??""}`);
  assert.ok(plan.planToken);
  assert.deepEqual((await ownedApp(id,owner)).records.__manifestCollections,before,"Planning must not execute");
  if(plan.requiresConfirmation)await assert.rejects(executeOwnedRuntime(owner,id,plan.planToken!,false),/Confirm/);
  const result=await executeOwnedRuntime(owner,id,plan.planToken!,true);
  assert.equal((await executeOwnedRuntime(owner,id,plan.planToken!,true)).message,"This command was already saved.");
  return {plan,result,records:(await ownedApp(id,owner)).records};
}
const stock=AppSpecSchema.parse({schemaVersion:2,name:"StockCheck",description:"Track product stock and reorder points",category:"Work",permissions:[],
  collections:[{id:"products",label:"Products",fields:[{key:"name",label:"Product",type:"text"},{key:"quantity",label:"Quantity",type:"number"},{key:"reorder_point",label:"Reorder point",type:"number"}]}],
  screens:[{id:"home",title:"Home",blocks:[{id:"units",label:"Units",type:"aggregate",collectionId:"products",aggregate:"sum",aggregateField:"quantity"}]},
    {id:"stock_screen",title:"Product stock",blocks:[{id:"stock_list",label:"Products",type:"collectionList",collectionId:"products",searchable:true},{id:"stock_entry",label:"Add product",type:"recordForm",collectionId:"products"}]}]});
let initial=applyAction(stock,{}, {action:"recordCreate",collectionId:"products",values:{name:"Orange Juice",quantity:20,reorder_point:5}});
initial=applyAction(stock,initial,{action:"recordCreate",collectionId:"products",values:{name:"Water",quantity:50,reorder_point:10}});
initial=applyAction(stock,initial,{action:"recordCreate",collectionId:"products",values:{name:"Flour",quantity:8,reorder_point:12}});
try{
  const stockId=await newApp(stock,initial);
  for(const [name,command] of [
    ["Original StockCheck utterance unchanged","We just sold 17 bottles of Orange Juice. Update my inventory and show me which products need restocking."],
    ["Indirect informal sale","looks like seventeen of the Orange Juice went out the door. reckon you could get the numbers straight and bring up whatever's low?"],
    ["Disfluency, self-correction, slang and negation","uh sold 7, nah make that 17, of the orange juice. sort the stock n pull up the low stuff yeah, dont touch the water"],
  ]){
    await check(name,async()=>{
      await reset(stockId,initial);const {records,result}=await run(stockId,command);
      assert.equal(records.__manifestCollections.products[0].quantity,3);
      assert.equal(records.__manifestCollections.products[1].quantity,50);
      assert.ok(result.querySummaries.some(s=>s.includes("Orange Juice")&&s.includes("Flour")&&!s.includes("Water")));
    });
  }
  await check("Contextual follow-up after accepted execution",async()=>{
    const {records,result}=await run(stockId,"yeah knock another two off that one n show me the low stuff again","stock_screen");
    assert.equal(records.__manifestCollections.products[0].quantity,1);
    assert.equal(records.__manifestCollections.products[1].quantity,50);
    assert.ok(result.querySummaries.some(s=>s.includes("Orange Juice")));
  });
  await check("Indirect navigation without data mutation",async()=>{
    const before=(await ownedApp(stockId,owner)).records.__manifestCollections;
    const {records,result}=await run(stockId,"nah leave the numbers alone, just chuck me back to where i can see the products","home");
    assert.equal(result.finalScreenId,"stock_screen");assert.deepEqual(records.__manifestCollections,before);
  });
  await check("Genuine duplicate-name ambiguity clarifies with no actions",async()=>{
    const duplicate=applyAction(stock,initial,{action:"recordCreate",collectionId:"products",values:{name:"Orange Juice",quantity:30,reorder_point:8}});
    await reset(stockId,duplicate);
    const plan=await planOwnedRuntime(owner,stockId,"knock a couple off the orange juice","stock_screen");
    assert.equal(plan.status,"clarification");assert.equal(plan.steps.length,0);
    assert.deepEqual((await ownedApp(stockId,owner)).records.__manifestCollections,duplicate.__manifestCollections);
  });
  const habit=AppSpecSchema.parse({schemaVersion:2,name:"Weekly habits",description:"Sessions and weekly goals",category:"Productivity",permissions:[],
    collections:[{id:"habits",label:"Habits",fields:[{key:"name",label:"Habit",type:"text"},{key:"completed",label:"Completed",type:"number"},{key:"target",label:"Weekly target",type:"number"}]}],
    screens:[{id:"home",title:"Home",blocks:[{id:"week",label:"Week",type:"text",text:"Weekly habits"}]},
      {id:"habits_screen",title:"Habits",blocks:[{id:"habit_list",label:"Habits",type:"collectionList",collectionId:"habits"},{id:"habit_entry",label:"Add habit",type:"recordForm",collectionId:"habits"}]}]});
  let habits=applyAction(habit,{}, {action:"recordCreate",collectionId:"habits",values:{name:"Reading",completed:1,target:5}});
  habits=applyAction(habit,habits,{action:"recordCreate",collectionId:"habits",values:{name:"Meditation",completed:5,target:5}});
  const habitId=await newApp(habit,habits);
  await check("Unrelated habit app, colloquial quantity and strict target boundary",async()=>{
    const {records,result}=await run(habitId,"managed a couple more reading sessions lol, chuck em on there n show me stuff i still aint hit the weekly target on");
    assert.equal(records.__manifestCollections.habits[0].completed,3);
    assert.equal(records.__manifestCollections.habits[1].completed,5);
    assert.ok(result.querySummaries.some(s=>s.includes("Reading")&&!s.includes("Meditation")));
  });
  let createdId:string|undefined;
  await check("Informal creation with multiple intents",async()=>{
    const result=await generateApp("yo i need a lil trail thing. count markers i spot, time a 5 min breather, n somewhere to jot a route note. separate views if it gets busy, no calendar or outside stuff");
    assert.equal(result.kind,"app");assert.ok(result.spec);
    const spec=AppSpecSchema.parse(result.spec);assert.equal(validateDefinition(spec).valid,true);
    for(const type of ["counter","timer"])assert.ok(spec.screens.some(s=>s.blocks.some(b=>b.type===type)),`Missing ${type}`);
    assert.ok(spec.screens.some(s=>s.blocks.some(b=>["form","recordForm"].includes(b.type))),"Missing editable notes");
    createdId=await newApp(spec);
    const counter=spec.screens.flatMap(s=>s.blocks).find(b=>b.type==="counter")!;
    const state=applyAction(spec,{}, {action:"adjust",blockId:counter.id,delta:4});
    await reset(createdId,state);
  });
  await check("Informal canonical edit preserves existing data and controls",async()=>{
    assert.ok(createdId,"Creation prerequisite did not complete");
    const before=await ownedApp(createdId,owner);
    const result=await editOwnedApp(owner,createdId,"nice, keep all that. would be handy to see markers per minute while that timer's going, ya know? dont wipe my stuff or get rid of any of the old controls");
    assert.equal(result.kind,"edited");
    const after=await ownedApp(createdId,owner),spec=AppSpecSchema.parse(after.spec);
    for(const [key,value] of Object.entries(before.records))assert.deepEqual(after.records[key],value,`Existing data changed: ${key}`);
    assert.ok(spec.screens.some(s=>s.blocks.some(b=>b.operation==="rate_per_minute")));
    const old=AppSpecSchema.parse(before.spec);
    for(const block of old.screens.flatMap(s=>s.blocks))assert.ok(spec.screens.some(s=>s.blocks.some(b=>b.id===block.id)));
  });
}finally{
  for(const id of created)await db.delete(manifestApps).where(eq(manifestApps.id,id));
  await pool.end();
  const report={provider:"LIVE",generatedAt:new Date().toISOString(),disposableAppsRemoved:created.length,
    pass:checks.filter(c=>c.status==="pass").length,fail:checks.filter(c=>c.status==="fail").length,checks};
  // Bundled entry lives in artifacts/api-server/dist; resolve from its process cwd instead.
  const path=process.cwd()+"/../../generated-artifacts";
  await mkdir(path,{recursive:true});await writeFile(path+"/semantic-acceptance-report.json",JSON.stringify(report,null,2));
  console.log(JSON.stringify({pass:report.pass,fail:report.fail,report:"generated-artifacts/semantic-acceptance-report.json"}));
  if(report.fail)process.exitCode=1;
}
