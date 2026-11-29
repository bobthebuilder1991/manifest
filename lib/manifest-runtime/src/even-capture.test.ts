import test from "node:test";
import assert from "node:assert/strict";
import {capturePage, openCaptureSession, type CaptureHost, type CapturePage, type CaptureDiagnostic} from "./even-capture.ts";
import {createScreenMenu} from "./hud-menu.ts";
import {AppSpecSchema} from "./index.ts";

function fixture() {
  let created = false, active = 0, starts = 0, rebuilds = 0, updates = 0;
  let listener: ((event: unknown) => void) | undefined;
  const key = {};
  const frames: string[] = [];
  const register = (page: CapturePage) => {
    assert.equal(page.containerTotalNum, page.textObject.length);
    assert.equal(new Set(page.textObject.map(t => t.containerID)).size, page.textObject.length);
    const captures = page.textObject.filter(t => t.isEventCapture === 1);
    assert.equal(captures.length, 1);
    active = captures[0]!.containerID;
  };
  const host: CaptureHost = {
    async create(page) {
      assert.ok(listener, "subscription must precede page creation");
      assert.equal(created, false, "startup is once per host, not once per React mount");
      starts++; created = true; register(page); return 0;
    },
    async rebuild(page) { assert.ok(created); rebuilds++; register(page); return true; },
    async upgrade(update) {
      updates++; frames.push(update.content);
      // Fault injection: model a host that replaces the upgraded text object,
      // losing omitted flags. This is NOT a claimed native simulator trace.
      if (update.containerID === active) active = 0;
      assert.equal(update.containerID, 2);
      assert.equal(update.containerName, "manifest-hud");
      return true;
    },
    subscribe(cb) { assert.equal(listener, undefined); listener = cb; return () => {listener = undefined;}; },
    async exit() { return true; },
  };
  return {host, key, frames, emit: (event: unknown) => {if (active) listener?.(event);},
    loseCapture: () => {active = 0;},
    get starts() {return starts;}, get rebuilds() {return rebuilds;},
    get updates() {return updates;}, get subscribed() {return Boolean(listener);},
    get active() {return active;},
  };
}
const click = {textEvent: {containerID: 1, eventType: 0}};

test("capture page has one static nonempty input owner, stable IDs and bounded display", () => {
  const page = capturePage("a".repeat(2001));
  assert.equal(page.containerTotalNum, 2);
  assert.deepEqual(page.textObject.map(t => [t.containerID, t.containerName, t.isEventCapture]),
    [[1, "manifest-input", 1], [2, "manifest-hud", 0]]);
  assert.equal(page.textObject[0]!.content, " ");
  assert.equal(page.textObject[1]!.content.length, 44);
  assert.ok(page.textObject.every(t => t.width === 576 && t.height === 288));
});

test("startup and reconnect preserve the screen menu; reconnect can register an edited menu by stable screen ID",async()=>{
  const f=fixture(),spec=AppSpecSchema.parse({schemaVersion:2,name:"Generic",description:"Move between tools",category:"Utilities",
    permissions:[],screens:[
      {id:"home",title:"Home",blocks:[{id:"count",type:"counter",label:"Count"}]},
      {id:"clock",title:"Clock",blocks:[{id:"timer",type:"timer",label:"Timer",duration:60}]},
    ]});
  const firstMenu=createScreenMenu(spec).menuObject;
  const pages:CapturePage[]=[];
  const create=f.host.create.bind(f.host),rebuild=f.host.rebuild.bind(f.host);
  f.host.create=async page=>{pages.push(page);return create(page)};
  f.host.rebuild=async page=>{pages.push(page);return rebuild(page)};
  const first=await openCaptureSession({...f,content:"home",menuObject:firstMenu,onEvent:()=>{}});
  first.disconnect();
  const edited=AppSpecSchema.parse({...spec,screens:spec.screens.map(s=>({...s,title:`New ${s.title}`}))});
  const nextMenu=createScreenMenu(edited).menuObject;
  const second=await openCaptureSession({...f,content:"edited",menuObject:nextMenu,onEvent:()=>{}});
  assert.equal(f.starts,1);assert.equal(f.rebuilds,1);
  assert.deepEqual(pages.map(p=>p.menuObject?.menuItems.map(i=>i.itemName)),[["Home","Clock"],["New Home","New Clock"]]);
  assert.deepEqual(pages[0]!.menuObject?.menuItems.map(i=>i.itemID),pages[1]!.menuObject?.menuItems.map(i=>i.itemID));
  second.disconnect();
});

test("capture survives ordinary text upgrades and navigation with replacement-host fault injection", async () => {
  const f = fixture(); let received = 0;
  const s = await openCaptureSession({...f, content: "screen one", onEvent: () => {received++;}});
  for (const frame of ["count 1", "timer 59", "screen two", "saved record"]) {
    await s.update(frame); f.emit(click);
  }
  assert.equal(received, 4); assert.equal(f.active, 1);
  assert.equal(f.starts, 1); assert.equal(f.rebuilds, 0); assert.equal(f.updates, 4);
  s.disconnect(); f.emit(click); assert.equal(received, 4);
});

test("exit invalidates queued HUD frames, drains in-flight native update, unsubscribes and reconnects",async()=>{
  const f=fixture(),order:string[]=[];let release!:()=>void,dead=false,writes=0;
  f.host.upgrade=async()=>{assert.equal(dead,false);order.push("update");if(++writes===1)await new Promise<void>(r=>release=r);return true;};
  f.host.exit=async()=>{order.push("exit");dead=true;return true;};
  const rebuild=f.host.rebuild;f.host.rebuild=async page=>{dead=false;return rebuild(page);};
  const s=await openCaptureSession({...f,content:"ready",onEvent:()=>{}});
  const inFlight=s.update("Saving");
  await new Promise<void>(r=>setImmediate(r));
  const stale=s.update("Score 8");
  const exit=s.exit();assert.equal(s.exit(),exit,"one native exit RPC per lifecycle");
  const late=assert.rejects(s.update("late timer"),/session ended/);
  release();await Promise.all([inFlight,stale,exit,late]);
  assert.deepEqual(order,["update","exit"]);assert.equal(f.subscribed,false);
  const recovered=await openCaptureSession({...f,content:"saved score 8",onEvent:()=>{}});
  await recovered.update("recovered");
  assert.deepEqual(order,["update","exit","update"]);assert.equal(f.active,1);assert.equal(f.rebuilds,1);
  recovered.disconnect();
});

test("host system exit invalidates input and display; notification before exit RPC response is not a false failure",async()=>{
  const f=fixture();let writes=0;
  f.host.upgrade=async()=>{writes++;return true;};
  const s=await openCaptureSession({...f,content:"ready",onEvent:()=>{}});
  f.host.exit=async()=>{f.emit({sysEvent:{eventType:7}});return true;};
  assert.equal(await s.exit(),true);assert.equal(f.subscribed,false);
  await assert.rejects(s.update("not allowed"),/session ended/);assert.equal(writes,0);
  const next=await openCaptureSession({...f,content:"new page",onEvent:()=>{}});
  f.emit({sysEvent:{eventType:7}});
  await assert.rejects(next.update("host closed page"),/session ended/);
  assert.equal(f.subscribed,false);assert.equal(writes,0);
});

test("disconnect, React remount and competing owner reconnect rebuild without repeated startup", async () => {
  const f = fixture(); let oldEvents = 0, newEvents = 0;
  const first = await openCaptureSession({...f, content: "first app", onEvent: () => {oldEvents++;}});
  first.disconnect();
  const second = await openCaptureSession({...f, content: "second app", onEvent: () => {newEvents++;}});
  f.emit(click); assert.equal(oldEvents, 0); assert.equal(newEvents, 1);
  const third = await openCaptureSession({...f, content: "new definition", onEvent: () => {newEvents++;}});
  first.disconnect(); second.disconnect(); // Old cleanup cannot remove third's listener.
  f.emit(click);
  assert.equal(newEvents, 2); assert.equal(f.starts, 1); assert.equal(f.rebuilds, 2);
  await assert.rejects(second.update("stale timer frame"), /session ended/);
  third.disconnect();
});

test("explicit re-registration rebuilds lost capture without touching runtime data", async () => {
  const f = fixture(); let count = 12;
  const s = await openCaptureSession({...f, content: "count 12", onEvent: () => {count++;}});
  f.loseCapture(); f.emit(click); assert.equal(count, 12);
  await s.register(); f.emit(click);
  assert.equal(count, 13); assert.equal(f.rebuilds, 1); assert.equal(f.starts, 1);
  s.disconnect();
});

for (const code of [1, 2, 3]) test(`startup rejection ${code} is visible and cannot dispatch actions`, async () => {
  const f = fixture(); const diagnostics: CaptureDiagnostic[] = []; let received = 0;
  f.host.create = async () => code;
  await assert.rejects(openCaptureSession({...f, content: "page", onEvent: () => {received++;},
    onDiagnostic: d => diagnostics.push(d)}), new RegExp(`SDK result ${code}`));
  assert.equal(f.subscribed, false); assert.equal(received, 0);
  assert.equal(diagnostics.at(-1)!.registrationResult, code);
  assert.equal(diagnostics.at(-1)!.phase, "error");
});

test("rebuild failure is not disguised as startup success; reconnect can recover", async () => {
  const f = fixture();
  (await openCaptureSession({...f, content: "first", onEvent: () => {}})).disconnect();
  const rebuild = f.host.rebuild;
  f.host.rebuild = async () => false;
  await assert.rejects(openCaptureSession({...f, content: "next", onEvent: () => {}}), /rebuild rejected/);
  f.host.rebuild = rebuild;
  const s = await openCaptureSession({...f, content: "retry", onEvent: () => {}});
  assert.equal(f.starts, 1); assert.equal(f.rebuilds, 1); s.disconnect();
});

test("aborted pending startup cannot publish a late session or overwrite a newer owner", async () => {
  const f = fixture(); const abort = new AbortController();
  const create = f.host.create;
  let release!: () => void;
  const gate = new Promise<void>(resolve => {release = resolve;});
  f.host.create = async page => {const result = await create(page); await gate; return result;};
  const first = openCaptureSession({...f, content: "old", signal: abort.signal, onEvent: () => {}});
  // Attach rejection handler immediately, before the native request resolves.
  const rejected = assert.rejects(first, /session ended/);
  await new Promise(resolve => setTimeout(resolve, 0));
  abort.abort();
  const second = openCaptureSession({...f, content: "new", onEvent: () => {}});
  release(); await rejected;
  const next = await second;
  assert.equal(f.starts, 1); assert.equal(f.rebuilds, 1); assert.equal(f.subscribed, true);
  next.disconnect();
});

test("pre-aborted connection makes no host call", async () => {
  const f = fixture(); const abort = new AbortController(); abort.abort();
  await assert.rejects(openCaptureSession({...f, content: "page", signal: abort.signal, onEvent: () => {}}), /cancelled/);
  assert.equal(f.starts, 0); assert.equal(f.subscribed, false);
});

test("diagnostics keep registration result and redact raw event and audio contents", async () => {
  const f = fixture(); const diagnostics: CaptureDiagnostic[] = [];
  const s = await openCaptureSession({...f, content: "private record", onEvent: () => {},
    onDiagnostic: d => diagnostics.push(d)});
  assert.equal(diagnostics.at(-1)!.phase, "registered");
  f.emit({textEvent: {containerID: 1, eventType: 0, currentSelectItemName: "private content"}, audioEvent: {audioPcm: "private audio"}});
  await s.update("private update");
  const last = diagnostics.at(-1)!;
  assert.equal(last.registrationMethod, "startup"); assert.equal(last.registrationResult, 0);
  assert.equal(last.phase, "receiving"); assert.equal(last.events, 1);
  assert.equal(last.lastEvent, "textEvent type=0 id=1");
  assert.doesNotMatch(JSON.stringify(diagnostics), /private/);
  s.disconnect();
});

test("failed display update blocks further actions until successful re-registration", async () => {
  const f = fixture(); let events = 0;
  const s = await openCaptureSession({...f, content: "page", onEvent: () => {events++;}});
  f.host.upgrade = async () => false;
  await assert.rejects(s.update("new page"), /update rejected/);
  f.emit(click); assert.equal(events, 0);
  await s.register(); f.emit(click); assert.equal(events, 1);
  s.disconnect();
});
