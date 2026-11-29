// Read-only reproduction of the previously published response serializer.
import {build} from "esbuild";
import {execFileSync,spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL(".",import.meta.url));
const oldSource=execFileSync("git",["show","88dc62a:lib/api-zod/src/generated/api.ts"],{encoding:"utf8"});
await build({stdin:{contents:oldSource,resolveDir:root,loader:"ts"},outfile:root+"dist/previous-response-schema-qa.mjs",platform:"node",format:"esm",bundle:true,external:["zod"]});
const contents=`
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {AppSpecSchema,applyAction} from "@workspace/manifest-runtime";
import {GetAppResponse,ComposeAppResponse} from "@workspace/api-zod";
const old=await import("./previous-response-schema-qa.mjs");
const {after}=JSON.parse(await readFile("../../generated-artifacts/stockcheck-edit-specs.json","utf8"));
const spec=AppSpecSchema.parse(after);
const records=applyAction(spec,{}, {action:"recordCreate",collectionId:"products",values:{product_name:"Orange Juice",sku:"",quantity:15,reorder_point:5,category:"general"}});
const app={id:"disposable-wire-qa",name:spec.name,description:spec.description,category:spec.category,spec,records,version:2,favorite:false,permissions:[],conversation:[],updatedAt:new Date().toISOString()};
for(const [name,legacy,current,payload,getSpec] of [
  ["GET saved app",old.GetAppResponse,GetAppResponse,app,x=>x.spec],
  ["POST edit response",old.ComposeAppResponse,ComposeAppResponse,{kind:"edited",message:"Applied",app},x=>x.app.spec],
]){
 const lost=getSpec(legacy.parse(payload));
 assert.equal(lost.rules[0].when.valueField,undefined);
 assert.equal(AppSpecSchema.safeParse(lost).success,false);
 const retained=getSpec(current.parse(payload));
 assert.equal(retained.rules[0].when.valueField,"reorder_point");
 assert.equal(retained.screens[0].blocks[2].filter.valueField,"reorder_point");
 assert.equal(retained.screens[2].blocks[1].filters[0].valueField,"reorder_point");
 assert.equal(AppSpecSchema.safeParse(retained).success,true);
 console.log(JSON.stringify({name,legacyResponse:"stripped valueField; runtime schema rejects",currentResponse:"retained all operands; runtime schema accepts"}));
}
`;
await build({stdin:{contents,resolveDir:root,loader:"ts"},outfile:root+"dist/response-roundtrip-qa.mjs",platform:"node",format:"esm",bundle:true,external:["zod","./previous-response-schema-qa.mjs"]});
const result=spawnSync(process.execPath,[root+"dist/response-roundtrip-qa.mjs"],{cwd:root,env:process.env,stdio:"inherit"});
process.exitCode=result.status??1;
