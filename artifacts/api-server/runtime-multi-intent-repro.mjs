// Explicit opt-in live-provider reproduction. Disposable data only; never reads saved user apps.
import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
if(process.env.RUN_LIVE_RUNTIME_REPRO!=="1")throw new Error("Opt in with RUN_LIVE_RUNTIME_REPRO=1; this calls the real provider.");
const directory=fileURLToPath(new URL(".",import.meta.url));
const out=directory+"dist/runtime-repro.mjs";
await build({stdin:{resolveDir:directory,loader:"ts",contents:`
import {AppSpecSchema,applyAction,validateRuntimeCommandPlan,executeRuntimeCommand} from "@workspace/manifest-runtime";
import {generateRuntimePlan} from "./src/lib/runtime-command-service";
import {pool} from "@workspace/db";
let spec=AppSpecSchema.parse({schemaVersion:2,name:"Disposable supplies",description:"Track product quantities and reorder levels",category:"Work",permissions:[],
collections:[{id:"products",label:"Products",fields:[{key:"name",label:"Product",type:"text"},{key:"quantity",label:"Quantity",type:"number"},{key:"reorder_point",label:"Reorder point",type:"number"}]}],
screens:[{id:"home",title:"Home",blocks:[{id:"total",type:"aggregate",label:"Units",collectionId:"products",aggregate:"sum",aggregateField:"quantity"}]},
{id:"stock",title:"Stock",blocks:[{id:"product_form",type:"recordForm",label:"Product",collectionId:"products"},{id:"product_list",type:"collectionList",label:"Products",collectionId:"products",searchable:true}]}]});
let records=applyAction(spec,{}, {action:"recordCreate",collectionId:"products",values:{name:"Orange Juice",quantity:20,reorder_point:5}});
records=applyAction(spec,records,{action:"recordCreate",collectionId:"products",values:{name:"Water",quantity:50,reorder_point:10}});
let command="We just sold 17 bottles of Orange Juice. Update my inventory and show me which products need restocking.";
const study=process.env.REPRO_DOMAIN==="study";
if(study){
  spec=AppSpecSchema.parse({schemaVersion:2,name:"Study commitments",description:"Track remaining study hours and original plans",category:"Work",permissions:[],
    collections:[{id:"subjects",label:"Subjects",fields:[{key:"name",label:"Subject",type:"text"},{key:"hours_left",label:"Hours left",type:"number"},{key:"planned_hours",label:"Planned hours",type:"number"}]}],
    screens:[{id:"home",title:"Home",blocks:[{id:"count",type:"counter",label:"Sessions"}]},{id:"study",title:"Subjects",blocks:[{id:"subjects_list",label:"Subjects",type:"collectionList",collectionId:"subjects"}]}]});
  records=applyAction(spec,{}, {action:"recordCreate",collectionId:"subjects",values:{name:"Physics",hours_left:9,planned_hours:6}});
  records=applyAction(spec,records,{action:"recordCreate",collectionId:"subjects",values:{name:"Biology",hours_left:12,planned_hours:5}});
  records=applyAction(spec,records,{action:"recordCreate",collectionId:"subjects",values:{name:"Chemistry",hours_left:6,planned_hours:6}});
  command="I spent four hours on Physics. Reduce its remaining hours and show subjects with less remaining work than their planned hours.";
}
if(process.env.REPRO_AMBIGUOUS==="1")records=applyAction(spec,records,{action:"recordCreate",collectionId:"products",values:{name:"Orange Juice",quantity:30,reorder_point:8}});
let candidate;
try{
 const plan=await generateRuntimePlan(command,spec,records,"home","hosted",[],value=>candidate=value);
 if(plan.status==="clarification"){
   console.log(JSON.stringify({provider:"LIVE",status:plan.status,question:plan.question,changed:false}));
   if(process.env.REPRO_AMBIGUOUS!=="1")process.exitCode=1;
 }else{
   const raw={status:plan.status,message:plan.message,steps:plan.steps,...(plan.question?{question:plan.question}:{})};
   const result=executeRuntimeCommand(spec,records,"home",raw,"live-oj-repro-1",true);
   const value=study?result.records.__manifestCollections.subjects[0].hours_left:result.records.__manifestCollections.products[0].quantity;
   const pass=value===(study?5:3)&&plan.steps.some(s=>s.kind==="action"&&s.action.action==="recordAdjust")&&result.querySummaries.some(s=>s.includes(study?"Physics":"Orange Juice")&&!s.includes(study?"Biology":"Water")&&(!study||!s.includes("Chemistry")))&&process.env.REPRO_AMBIGUOUS!=="1";
   console.log(JSON.stringify({provider:"LIVE",pass,status:plan.status,steps:plan.steps,value,queries:result.querySummaries}));
   if(!pass)process.exitCode=1;
 }
}catch(error){
 // Candidate contains only the disposable fixture above; no real records or audio are involved.
 let validation;
 try{validateRuntimeCommandPlan(spec,records,"home",candidate);}catch(e){validation=e instanceof Error?e.message:String(e);}
 console.log(JSON.stringify({provider:"LIVE",error:error.message,validation,candidate}));
 process.exitCode=1;
}finally{await pool.end();}
`},bundle:true,platform:"node",format:"esm",outfile:out,external:["pg-native","sharp","esbuild","@replit/connectors-sdk","pino"],banner:{js:'import {createRequire} from "node:module";globalThis.require=createRequire(import.meta.url);'}});
const child=spawnSync(process.execPath,[out],{cwd:directory,env:process.env,stdio:"inherit"});
process.exitCode=child.status??1;
