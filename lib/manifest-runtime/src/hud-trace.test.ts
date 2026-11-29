import test from "node:test";
import assert from "node:assert/strict";
import {createHudTrace, observeEvenTransport, projectEvenInput, safeTraceError} from "./hud-trace.ts";
import {decodeEvenGesture} from "./hud-interaction.ts";

test("source-qualified default system clicks decode without admitting empty, unknown or lifecycle events", () => {
  for (const source of [1,2,3]) for (const value of [undefined,null]) {
    const event = {jsonData:{eventSource:source,eventType:value},sysEvent:{eventSource:source}};
    assert.equal(decodeEvenGesture(event), "click");
  }
  for (const event of [{sysEvent:{}},{sysEvent:{eventSource:0}},{sysEvent:{eventSource:999}},
    {sysEvent:{eventSource:1,imuData:{x:0}}},{sysEvent:{eventSource:1,eventType:4}},
    {jsonData:{eventType:"UNKNOWN"},sysEvent:{eventSource:1}}])
    assert.equal(decodeEvenGesture(event), null);
});

test("raw projection distinguishes absent/null/zero and excludes text, audio and unrelated data", () => {
  for (const [raw,expected] of [[undefined,"absent"],[null,"null"],[0,0]] as const) {
    const projection=projectEvenInput({type:"ListenEvenAppData",method:"evenHubEvent",
      data:["sysEvent",{eventType:raw,eventSource:1,secret:"DO_NOT_COPY"}]})!;
    assert.equal(projection.eventType,expected); assert.equal(projection.channel,"sysEvent");
    assert.doesNotMatch(JSON.stringify(projection),/DO_NOT_COPY/);
  }
  assert.equal(projectEvenInput({method:"evenHubEvent",data:["audioEvent",{audioPcm:"DO_NOT_COPY"}]}),null);
});

test("transport observer forwards original arguments, receiver and result exactly once", () => {
  const trace=createHudTrace();let calls=0;
  const host={_listenEvenAppMessage(this:unknown, value:unknown){calls++;assert.equal(this,host);return value;}};
  const original=host._listenEvenAppMessage;
  const observer=observeEvenTransport(host,trace.add);
  const input={method:"evenHubEvent",data:["sysEvent",{eventSource:1}]};
  assert.equal(host._listenEvenAppMessage(input),input);assert.equal(calls,1);
  assert.equal(observer.current(),true);assert.match(trace.json(),/transport.received/);
  observer.stop();assert.equal(host._listenEvenAppMessage,original);
  const broken=observeEvenTransport(host,stage=>{if(stage==="transport.received")throw new Error("observer failure");});
  assert.equal(host._listenEvenAppMessage(input),input);assert.equal(calls,2);broken.stop();
});

test("bounded trace drops credentials, records, private messages and unapproved metadata", () => {
  const trace=createHudTrace(3);
  for(let i=0;i<10;i++)trace.add("dispatch.started",{targetId:"observed:increment",beforeValue:i,
    records:{email:"DO_NOT_COPY"},token:"DO_NOT_COPY",errorMessage:"DO_NOT_COPY"});
  trace.add("dispatch.error",safeTraceError({name:"Error",status:403,message:"DO_NOT_COPY"}));
  const entries=JSON.parse(trace.json());
  assert.equal(entries.length,3);assert.equal(entries.at(-1).httpStatus,403);
  assert.doesNotMatch(trace.json(),/DO_NOT_COPY|errorMessage|records|token/);
});
