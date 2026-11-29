// Read-only comparison of owner-authorized definitions using synthetic records.
import {build} from "esbuild";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL(".",import.meta.url));
const contents=`
import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {AppSpecSchema,migrateRecords} from "@workspace/manifest-runtime";
import {GetAppResponse,ComposeAppResponse} from "@workspace/api-zod";
const old=await import("./previous-response-schema-qa.mjs");
const specs=JSON.parse(await readFile("../../generated-artifacts/app-compatibility-specs.json","utf8"));
const stockFixture=JSON.parse(await readFile("../../generated-artifacts/stockcheck-disposable-view.json","utf8")).app;
for(const [role,input] of Object.entries(specs)){
 const spec=AppSpecSchema.parse(input);
 const records=role==="affected"?structuredClone(stockFixture.records):{__qaPreservation:{count:7,nested:["keep"]}};
 const savedRecords=structuredClone(records);
 const migrated=migrateRecords(spec,spec,records);
 if(role==="affected")assert.deepEqual(migrated.__manifestCollections,records.__manifestCollections);
 else assert.deepEqual(migrated.__qaPreservation,records.__qaPreservation);
 assert.deepEqual(records,savedRecords);
 const payload={id:"disposable-"+role,name:spec.name,description:"Disposable edit boundary QA",
   category:spec.category,spec,records,version:role==="working"?1:2,
   favorite:false,permissions:[],conversation:[],updatedAt:"2026-11-29T00:00:00.000Z"};
 for(const [transport,previous,current,value,extract] of [
   ["GET",old.GetAppResponse,GetAppResponse,payload,x=>x],
   ["edit",old.ComposeAppResponse,ComposeAppResponse,{kind:"edited",message:"Fixture",app:payload},x=>x.app],
 ]){
   const prior=extract(previous.parse(value));
   const repaired=extract(current.parse(value));
   const before=AppSpecSchema.safeParse(prior.spec);
   const after=AppSpecSchema.safeParse(repaired.spec);
   assert.equal(before.success,role==="working");
   assert.equal(after.success,true);
   assert.deepEqual(after.data,spec);
   assert.deepEqual(repaired.records,savedRecords);
   assert.deepEqual(prior.records,savedRecords);
   assert.deepEqual(records,savedRecords);
   console.log(JSON.stringify({role,transport,legacyRuntimeAccepted:before.success,currentRuntimeAccepted:after.success,currentDefinitionPreserved:true,syntheticRecordsPreserved:true,noOpMigrationPreserved:true}));
   if(role==="working"&&transport==="GET"){
     await writeFile("../../generated-artifacts/court-disposable-view.json",JSON.stringify({app:repaired}));
     await writeFile("../../generated-artifacts/court-disposable-legacy.json",JSON.stringify(prior));
   }
 }
}
`;
const outfile=root+"dist/app-compatibility-qa.mjs";
await build({stdin:{contents,resolveDir:root,loader:"ts"},outfile,bundle:true,platform:"node",format:"esm",
 external:["zod","./previous-response-schema-qa.mjs"]});
const result=spawnSync(process.execPath,[outfile],{cwd:root,stdio:"inherit"});
process.exitCode=result.status??1;
