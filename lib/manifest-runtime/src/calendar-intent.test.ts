import test from "node:test";
import assert from "node:assert/strict";
import {calendarInstant,calendarStepDetails,formatCalendarHud} from "./calendar-intent.ts";
import {validateRuntimeCommandPlan,executeRuntimeCommand} from "./runtime-command.ts";
import {AppSpecSchema} from "./index.ts";
const spec=AppSpecSchema.parse({schemaVersion:1,name:"Field visits",description:"Track field work",category:"Utilities",
  permissions:[],screens:[{id:"home",title:"Visits",blocks:[{id:"visits",type:"counter",label:"Visits"}]}]});
const event={kind:"calendarCreate" as const,label:"Create",summary:"Manifest Demo Test",
  startLocal:"2026-11-30T10:00:00",endLocal:"2026-11-30T10:15:00",timeZone:"America/New_York"};
const ready=(steps:unknown[])=>({status:"ready",message:"Review only",steps});
test("exact 15-minute appointment resolves in the user's zone, not server UTC",()=>{
  const d=calendarStepDetails(event);
  assert.equal(d.start,"2026-11-30T15:00:00.000Z");assert.equal(d.end,"2026-11-30T15:15:00.000Z");
  assert.match(d.label,/primary Google Calendar/);assert.match(d.label,/America\/New_York/);
});
test("DST gaps, folds, invalid dates and unknown zones require clarification",()=>{
  for(const [local,zone] of [["2026-03-08T02:30:00","America/New_York"],["2026-11-01T01:30:00","America/New_York"],
    ["2026-02-30T10:00:00","UTC"],["2026-12-01T10:00:00","Unknown/Place"]])
    assert.throws(()=>calendarInstant(local!,zone!));
});
test("quarter-hour offset zones resolve correctly and reject reversed or excessive spans",()=>{
  assert.equal(calendarInstant("2026-12-01T10:00:00","Asia/Kathmandu"),"2026-12-01T04:15:00.000Z");
  assert.throws(()=>calendarStepDetails({...event,endLocal:"2026-11-30T09:59:00"}));
  assert.throws(()=>calendarStepDetails({...event,endLocal:"2026-12-10T10:00:00"}));
});
test("legacy and novel app definitions need no Calendar blocks; writes always require confirmation",()=>{
  const result=validateRuntimeCommandPlan(spec,{},"home",ready([event]));
  assert.equal(result.requiresConfirmation,true);assert.equal(result.actions.length,0);
  assert.throws(()=>executeRuntimeCommand(spec,{},"home",ready([event]),"calendar-command-1",true),/external tool executor/);
});
test("standalone cannot silently execute Calendar; multiple writes and local mutations are not partially executed",()=>{
  assert.throws(()=>validateRuntimeCommandPlan(spec,{},"home",ready([event]),"standalone"),/hosted/);
  assert.throws(()=>validateRuntimeCommandPlan(spec,{},"home",ready([event,event])),/one Calendar event/);
  assert.throws(()=>validateRuntimeCommandPlan(spec,{},"home",ready([event,{kind:"action",label:"add",action:{action:"increment",blockId:"visits"}}])),/cannot be atomic/);
});
test("Calendar reads validate requested range, timezone and schema without fabricating results",()=>{
  const read={kind:"calendarRead",label:"Read",timeMin:"2026-11-30T00:00:00-05:00",timeMax:"2026-12-01T00:00:00-05:00",timeZone:"America/New_York"};
  assert.equal(validateRuntimeCommandPlan(spec,{},"home",ready([read])).requiresConfirmation,false);
  assert.throws(()=>calendarStepDetails({...read,timeMax:"2027-01-30T00:00:00Z"}));
  assert.throws(()=>calendarStepDetails({...read,calendarId:"someone-else"}));
});
test("opt-in Calendar HUD rendering is bounded, readable and reports omitted results",()=>{
  const text=formatCalendarHud(("A long event title with details for the companion\n").repeat(20));
  assert.ok(text.split("\n").length<=9);assert.ok(text.split("\n").every(line=>line.length<=44));
  assert.match(text,/More on your companion/);
});
