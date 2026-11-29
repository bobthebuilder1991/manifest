import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {eq} from "drizzle-orm";
import {db,manifestApps,manifestVersions} from "@workspace/db";
import {AppSpecSchema,applyAction,type AppSpec} from "@workspace/manifest-runtime";
import {
  GetAppResponse,ComposeAppResponse,UpdateAppResponse,DuplicateAppResponse,
  RollbackAppResponse,RunAppActionResponse,RemixAppResponse,RunAppActionBody,
} from "@workspace/api-zod";
import {assertSpecTransport,createOwnedApp,editOwnedApp,ownedApp,appView,HttpError} from "./manifest-service";

const comparison={field:"amount",operator:"lt" as const,valueField:"minimum"};
const spec=AppSpecSchema.parse({schemaVersion:2,name:"Resource monitor",description:"Compare each resource against its own minimum",category:"Work",permissions:[],
  collections:[{id:"resources",label:"Resources",fields:[
    {key:"name",label:"Resource",type:"text"},{key:"amount",label:"Amount",type:"number"},{key:"minimum",label:"Minimum",type:"number"},
  ],predicates:[{id:"low",label:"Below minimum",condition:comparison}]}],
  screens:[{id:"home",title:"Resources",blocks:[
    {id:"count",type:"aggregate",label:"Below minimum",collectionId:"resources",aggregate:"count",predicateId:"low",filter:comparison},
    {id:"list",type:"collectionList",label:"Below minimum",collectionId:"resources",predicateId:"low",filters:[comparison]},
    {id:"form",type:"recordForm",label:"Resource",collectionId:"resources"},
  ]}],
  rules:[{id:"low_warning",event:"record.updated",effect:"warning",collectionId:"resources",when:comparison,message:"Resource below its own minimum."}],
});
function snapshot(){
  const records=applyAction(spec,{}, {action:"recordCreate",collectionId:"resources",values:{name:"Resource A",amount:15,minimum:5}});
  return {id:randomUUID(),name:spec.name,description:spec.description,category:spec.category,
    version:2,favorite:false,spec,records,permissions:[],conversation:[],updatedAt:new Date().toISOString()};
}

test("all app response serializers preserve canonical operands, predicates, stable IDs and records",()=>{
  const app=snapshot();
  for(const schema of [GetAppResponse,UpdateAppResponse,DuplicateAppResponse,RollbackAppResponse,RunAppActionResponse,RemixAppResponse]) {
    const wire=schema.parse(app);
    assert.deepEqual(wire.spec,spec);
    assert.deepEqual(wire.records,app.records);
    assert.equal(AppSpecSchema.safeParse(wire.spec).success,true);
  }
  for(const kind of ["created","edited"] as const) {
    const wire=ComposeAppResponse.parse({kind,message:"Applied",app});
    assert.deepEqual(wire.app!.spec,spec);
    assert.deepEqual(wire.app!.records,app.records);
  }
  const query=RunAppActionBody.parse({action:"query",blockId:"list",query:{replaceFilters:true,filters:[comparison]}});
  assert.equal(query.query!.filters![0]!.valueField,"minimum");
  assert.equal(query.query!.replaceFilters,true);
});

test("precommit transport guard rejects a lossy or rejecting serializer without hiding unsupported fields",()=>{
  const lossy=z.unknown().transform(raw=>{
    const copy=structuredClone(raw as AppSpec);
    delete copy.rules![0]!.when!.valueField;
    return copy;
  });
  assert.throws(()=>assertSpecTransport(spec,lossy),error=>
    error instanceof HttpError&&error.status===503&&/No definition was saved/.test(error.message));
  assert.throws(()=>assertSpecTransport(spec,z.never()),error=>error instanceof HttpError&&error.status===503);
  assert.deepEqual(assertSpecTransport(spec),spec);
});

test("legacy zero-to-field edit persists once, round-trips safely and preserves resource records and identifiers",async()=>{
  const before:AppSpec=structuredClone(spec);
  delete before.collections![0]!.predicates;
  delete before.screens[0]!.blocks[0]!.predicateId;
  delete before.screens[0]!.blocks[1]!.predicateId;
  const zero={field:"amount",operator:"lte" as const,value:0};
  before.screens[0]!.blocks[0]!.filter=zero;
  before.screens[0]!.blocks[1]!.filters=[zero];
  before.rules![0]!.when=zero;
  const owner="transport_qa_"+randomUUID();
  const app=await createOwnedApp(before,owner,"Disposable transport regression");
  try {
    const records=applyAction(before,{}, {action:"recordCreate",collectionId:"resources",values:{name:"Resource A",amount:15,minimum:5}});
    await db.update(manifestApps).set({records}).where(eq(manifestApps.id,app.id));
    const edited=await editOwnedApp(owner,app.id,"Warn below each resource's own minimum; preserve records.",
      async()=>({kind:"app" as const,message:"Applied",spec,questions:undefined}));
    assert.equal(edited.kind,"edited");
    const saved=await ownedApp(app.id,owner);
    assert.equal(saved.version,2);
    assert.deepEqual(saved.records.__manifestCollections,records.__manifestCollections);
    const response=ComposeAppResponse.parse(edited);
    assert.deepEqual(response.app!.spec,spec);
    assert.deepEqual(GetAppResponse.parse(appView(saved)).spec,spec);
    const history=await db.select().from(manifestVersions).where(eq(manifestVersions.appId,app.id));
    assert.deepEqual(history.map(v=>v.version).sort(),[1,2]);
  } finally {
    await db.delete(manifestApps).where(eq(manifestApps.id,app.id));
  }
});
