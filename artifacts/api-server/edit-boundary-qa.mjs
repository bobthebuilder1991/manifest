// Explicit, disposable development-only QA. Never reads or writes production.
import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
if(process.env.RUN_DISPOSABLE_EDIT_QA!=="1"||process.env.NODE_ENV==="production")
  throw new Error("Development-only RUN_DISPOSABLE_EDIT_QA=1 required.");
const root=fileURLToPath(new URL(".",import.meta.url));
const entry=`
import {readFile} from "node:fs/promises";
import {createOwnedApp,newVersion,appView,ownedApp} from "./src/lib/manifest-service";
import {AppSpecSchema,applyAction} from "@workspace/manifest-runtime";
import {db,pool,manifestApps} from "@workspace/db";
import {eq} from "drizzle-orm";
const [owner,mode="seed",id]=process.argv.slice(2);
if(!owner)throw new Error("Disposable test owner required.");
try {
 const fixtures=JSON.parse(await readFile("../../generated-artifacts/stockcheck-edit-specs.json","utf8"));
 if(mode==="seed"){
   const spec=AppSpecSchema.parse({...fixtures.before,description:"Disposable edit boundary QA"});
   const app=await createOwnedApp(spec,owner,"Disposable edit boundary QA");
   const records=applyAction(spec,{}, {action:"recordCreate",collectionId:"products",values:{product_name:"Orange Juice",sku:"",quantity:15,reorder_point:5,category:"general"}});
   await db.update(manifestApps).set({records}).where(eq(manifestApps.id,app.id));
   console.log(JSON.stringify({id:app.id,version:1}));
 }else {
   const app=await ownedApp(id,owner);
   if(app.description!=="Disposable edit boundary QA")throw new Error("Only this fixture's disposable apps are allowed.");
   if(mode==="apply"||mode==="apply-legacy-response"){
     const spec=AppSpecSchema.parse({...fixtures.after,description:"Disposable edit boundary QA"});
     const request="Don't wait until a product runs out to tell me to restock. Show products whenever their inventory falls below their individual reorder points. Keep all my existing inventory records.";
     const updated=await newVersion(app,spec,"Disposable saved v2 reproduction",[
       {role:"user",content:request},
       {role:"assistant",content:"Updated comparisons, warnings, list and count while preserving the existing product records."},
     ]);
     let result={kind:"edited",message:"Applied fixture edit",app:appView(updated)};
     if(mode==="apply-legacy-response"){
       const old=await import("./previous-response-schema-qa.mjs");
       result=old.ComposeAppResponse.parse(result);
     }
     console.log(JSON.stringify(result));
   }else if(mode==="legacy-view"){
     const old=await import("./previous-response-schema-qa.mjs");
     console.log(JSON.stringify(old.GetAppResponse.parse(appView(app))));
   }else if(mode==="cleanup"){
     await db.delete(manifestApps).where(eq(manifestApps.id,id));
     console.log(JSON.stringify({deleted:id}));
   }else throw new Error("Unknown fixture mode.");
 }
}finally{await pool.end();}
`;
const out=root+"dist/edit-boundary-qa.mjs";
await build({stdin:{contents:entry,resolveDir:root,sourcefile:"edit-boundary-qa.ts",loader:"ts"},outfile:out,bundle:true,platform:"node",format:"esm",
  external:["pg-native","sharp","esbuild","pino","@replit/connectors-sdk","./previous-response-schema-qa.mjs"],
  banner:{js:'import {createRequire} from "node:module";globalThis.require=createRequire(import.meta.url);'}});
const result=spawnSync(process.execPath,[out,...process.argv.slice(2)],{cwd:root,env:process.env,stdio:"inherit"});
process.exitCode=result.status??1;
