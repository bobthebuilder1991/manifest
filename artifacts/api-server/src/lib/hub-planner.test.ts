import test from "node:test";
import assert from "node:assert/strict";
import {interpretHub} from "./hub-planner";
test("semantic Hub provider output is validated against owner-scoped app IDs",async()=>{
  const apps=[{id:"owned",name:"Novel sensor journal",description:"Field observations"}];
  const decision=await interpretHub({command:"Open that journal and chuck a couple more readings in",activeAppId:"owned"},apps,
    async()=>JSON.stringify({kind:"operate",message:"Use your journal",appId:"owned",prompt:"Open the journal and add two readings"}));
  assert.equal(decision.appId,"owned");assert.equal(decision.kind,"operate");
  await assert.rejects(interpretHub({command:"Open another app"},apps,async()=>JSON.stringify({kind:"launch",message:"Open",appId:"other-owner"})),/safely/);
  await assert.rejects(interpretHub({command:"Prepare this"},apps,async()=>JSON.stringify({kind:"submit_publicly",message:"Submitted"})),/safely/);
});
test("confirmation does not exist without a pending review; malformed provider output fails closed",async()=>{
  const apps=[{id:"owned",name:"Tracker"}];
  assert.equal((await interpretHub({command:"Yep do it"},apps,async()=>JSON.stringify({kind:"confirm",message:"Yes"}))).kind,"clarification");
  assert.equal((await interpretHub({command:"Yep do it",pending:"Private create review"},apps,async()=>JSON.stringify({kind:"confirm",message:"Yes"}))).kind,"confirm");
  await assert.rejects(interpretHub({command:"A request"},apps,async()=>"not JSON"),/safely/);
});
