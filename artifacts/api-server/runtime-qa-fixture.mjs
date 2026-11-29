// Disposable development-only browser QA seed; never touches existing apps or calls a provider.
import {build} from "esbuild";
import {fileURLToPath} from "node:url";
import {writeFile,mkdir} from "node:fs/promises";
const owner=process.argv[2];
if(!owner||process.env.NODE_ENV==="production")throw new Error("Supply a development test owner; production is forbidden.");
const directory=fileURLToPath(new URL(".",import.meta.url));
const output=fileURLToPath(new URL("./dist/runtime-qa-seed.mjs",import.meta.url));
const contents=`
import {createOwnedApp} from "./src/lib/manifest-service";
import {planOwnedRuntime} from "./src/lib/runtime-command-service";
import {AppSpecSchema,applyAction} from "@workspace/manifest-runtime";
import {pool,db,manifestApps} from "@workspace/db";
import {eq} from "drizzle-orm";
const owner=process.argv[2];
try{
if(process.argv[3]==="inventory"){
  const spec=AppSpecSchema.parse({schemaVersion:2,name:"Inventory voice QA",description:"Disposable multi-intent regression",category:"Work",permissions:[],
    collections:[{id:"products",label:"Products",fields:[{key:"name",label:"Product",type:"text"},{key:"quantity",label:"Quantity",type:"number"},{key:"reorder_point",label:"Reorder point",type:"number"}]}],
    screens:[{id:"home",title:"Home",blocks:[{id:"total",label:"Units",type:"aggregate",collectionId:"products",aggregate:"sum",aggregateField:"quantity"}]},
      {id:"stock",title:"Stock",blocks:[{id:"products_list",label:"Products",type:"collectionList",collectionId:"products"}]}]});
  const app=await createOwnedApp(spec,owner,"Disposable inventory voice regression");
  let records=applyAction(spec,{}, {action:"recordCreate",collectionId:"products",values:{name:"Orange Juice",quantity:20,reorder_point:5}});
  records=applyAction(spec,records,{action:"recordCreate",collectionId:"products",values:{name:"Water",quantity:50,reorder_point:10}});
  await db.update(manifestApps).set({records}).where(eq(manifestApps.id,app.id));
  const generator=async()=>({status:"ready",message:"Review fixture plan",steps:[
    {kind:"navigate",label:"Open Stock",screenId:"stock"},
    {kind:"action",label:"Orange Juice quantity: 20 → 3",action:{action:"recordAdjust",collectionId:"products",recordId:records.__manifestCollections.products[0].id,match:{name:"Orange Juice"},adjustments:{quantity:-17}}},
    {kind:"action",label:"Find restocking products",action:{action:"query",blockId:"products_list",query:{filters:[{field:"quantity",operator:"lte",valueField:"reorder_point"}]}}},
    {kind:"read",label:"Read restocking products",blockId:"products_list"}],requiresConfirmation:true,confirmationReasons:["Change quantity"],finalScreenId:"stock",navigateToHub:false});
  const plan=await planOwnedRuntime(owner,app.id,"Disposable sale","home",[],generator);
  if(process.env.QA_SMOKE_CLEANUP==="1"){
    if(!plan.planToken)throw new Error("Fixture plan missing");
    await db.delete(manifestApps).where(eq(manifestApps.id,app.id));
    console.log(JSON.stringify({verified:true,deleted:true,providerCalls:0}));
  }else console.log(JSON.stringify({id:app.id,plan}));
}else{
const spec=AppSpecSchema.parse({schemaVersion:2,name:"Voice QA fixture",description:"Disposable runtime command test",category:"Utilities",permissions:[],
screens:[{id:"home",title:"Observations",blocks:[{id:"count",label:"Observations",type:"counter",initial:0}]}]});
const app=await createOwnedApp(spec,owner,"Disposable voice browser QA fixture");
const generator=async()=>({status:"ready",message:"Review fixture plan; no real provider called",steps:[{kind:"action",label:"adjust Observations: 3",action:{action:"adjust",blockId:"count",delta:3}}],requiresConfirmation:false,confirmationReasons:[],finalScreenId:"home",navigateToHub:false});
const plan=await planOwnedRuntime(owner,app.id,"add three observations","home",[],generator);
console.log(JSON.stringify({id:app.id,plan}));
}
}finally{await pool.end();}
`;
await mkdir(new URL("./dist/",import.meta.url),{recursive:true});
await build({absWorkingDir:directory,stdin:{contents,resolveDir:directory,loader:"ts",sourcefile:"runtime-qa.ts"},
  bundle:true,platform:"node",format:"esm",outfile:output,external:["pg-native","pino"],
  banner:{js:'import {createRequire} from "node:module";globalThis.require=createRequire(import.meta.url);'}});
const {spawnSync}=await import("node:child_process");
const result=spawnSync(process.execPath,[output,owner,process.argv[3]??""],{env:{...process.env,NODE_ENV:"development"},encoding:"utf8"});
process.stdout.write(result.stdout);process.stderr.write(result.stderr);process.exitCode=result.status??1;
