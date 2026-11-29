import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, webcrypto } from "node:crypto";
import {createHash} from "node:crypto";
import {createRequire} from "node:module";
import vm from "node:vm";
import { dirname, join } from "node:path";
import { readFile, stat } from "node:fs/promises";
import { build } from "esbuild";
import { parseHTML } from "linkedom";
import { evenHubEventFromJson, OsEventTypeList, validateEvenHubPageContainer, validateEvenHubPageContainerMenu,CreateStartUpPageContainer,TextContainerProperty,ImageContainerProperty } from "@evenrealities/even_hub_sdk";
import { AppSpecSchema, createHudController, createHudTrace, createScreenMenu, decodeEvenGesture, initializeRecords, applyAction,capturePageWithMenu } from "@workspace/manifest-runtime";
import { buildRelease, downloadCache } from "./manifest-export";

const root=process.cwd().endsWith("api-server")?join(process.cwd(),"../.."):process.cwd();
type HudTile={containerID:number;containerName:string;imageData:number[];key:string};
test("native pairing-to-Hub handoff replaces menu registration and routes official wire events only to the active owner",async()=>{
  const compiled=await build({stdin:{contents:`export {connectEven} from "./artifacts/manifest/src/lib/even-bridge";`,resolveDir:root},
    bundle:true,write:false,format:"esm",platform:"browser"});
  const {connectEven}=await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0]!.text).toString("base64")}`);
  const listeners=new Set<(event:unknown)=>void>(),oldItems:number[]=[],hubItems:number[]=[],menus:number[][]=[];
  const page=(p:any)=>{menus.push(p.menuObject.menuItems.map((i:any)=>i.itemID));};
  const bridge={createStartUpPageContainer:async(p:any)=>{page(p);return 0;},
    rebuildPageContainer:async(p:any)=>{page(p);return true;},textContainerUpgrade:async()=>true,
    onEvenHubEvent:(fn:(event:unknown)=>void)=>{listeners.add(fn);return()=>listeners.delete(fn);},
    shutDownPageContainer:async()=>true};
  const spec=AppSpecSchema.parse({schemaVersion:1,name:"Hub boundary",description:"Disposable menu handoff fixture",category:"Utilities",permissions:[],
    screens:[{id:"home",title:"Home",blocks:[{id:"count",type:"counter",label:"Samples",initial:0}]}]});
  let appClicks=0;
  const first=await connectEven(spec,()=>({}),()=>appClicks++,async()=>bridge,{menuOverride:{menuItems:[
    {itemID:51001,itemName:"Check pairing"},{itemID:51002,itemName:"Exit Manifest"}]},onMenuItem:(id:number)=>oldItems.push(id)});
  first.disconnect();
  const second=await connectEven(spec,()=>({}),()=>appClicks++,async()=>bridge,{menuOverride:{menuItems:[
    {itemID:50001,itemName:"Speak to Manifest"},{itemID:50005,itemName:"Your library"}]},onMenuItem:(id:number)=>hubItems.push(id)});
  assert.deepEqual(menus.at(-1),[50001,50005]);assert.equal(listeners.size,1);
  for(const id of [50001,50005])for(const listener of listeners)listener(evenHubEventFromJson({type:"menuItemClickEvent",jsonData:{itemID:id}}));
  assert.deepEqual(hubItems,[50001,50005]);assert.deepEqual(oldItems,[]);assert.equal(appClicks,0);
  second.disconnect();assert.equal(listeners.size,0);
});
test("glasses Hub audio reuses its active capture page and preserves gesture subscriptions",async()=>{
  const compiled=await build({stdin:{contents:`
    export {loadEvenAudioBridge} from "./artifacts/manifest/src/lib/even-bridge";
    export {createEvenAudioCapture} from "./artifacts/manifest/src/lib/even-audio-capture";
  `,resolveDir:root},bundle:true,write:false,format:"esm",platform:"browser"});
  const {loadEvenAudioBridge,createEvenAudioCapture}=await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0]!.text).toString("base64")}`);
  const listeners=new Set<(event:unknown)=>void>(),calls:unknown[]=[];let pages=0,clicks=0;
  const appListener=(event:unknown)=>{if(decodeEvenGesture(event)==="click")clicks++;};listeners.add(appListener);
  const bridge={
    audioControl:async(open:boolean,source:unknown)=>{calls.push([open,source]);return true;},
    onEvenHubEvent:(fn:(event:unknown)=>void)=>{listeners.add(fn);return()=>listeners.delete(fn);},
    createStartUpPageContainer:async()=>{pages++;return 0;},rebuildPageContainer:async()=>{pages++;return 0;},
  };
  const capture=createEvenAudioCapture(()=>loadEvenAudioBridge({reuseActivePage:true},async()=>bridge),"glasses",()=>{},()=>{});
  await capture.start(true);
  for(const fn of listeners)fn(evenHubEventFromJson({type:"audioEvent",jsonData:{audioPcm:Array.from({length:6400},(_,i)=>[232,3,24,252][i%4]),source:"glasses"}}));
  for(const fn of listeners)fn(evenHubEventFromJson({type:"sysEvent",jsonData:{eventType:OsEventTypeList.CLICK_EVENT,eventSource:1}}));
  const wav=await capture.stop();
  assert.equal(pages,0,"dictation must not steal the active Hub capture owner");
  assert.equal(clicks,1);assert.equal(listeners.size,1);assert.equal(listeners.has(appListener),true);
  assert.equal(wav.size,6444);assert.equal(Buffer.from(await wav.arrayBuffer()).subarray(0,4).toString(),"RIFF");
  assert.deepEqual(calls.map(v=>(v as unknown[])[0]),[true,false]);
});
// Compile the actual client module without pulling DOM globals into the Node server's type scope.
const rasterModule=await build({entryPoints:[join(root,"artifacts/manifest/src/lib/hud-raster.ts")],bundle:true,write:false,format:"esm",platform:"browser"});
const {createHudPainter,queueHudBridge}=await import("data:text/javascript;base64,"+Buffer.from(rasterModule.outputFiles[0]!.text).toString("base64"));
const spec=AppSpecSchema.parse({
  schemaVersion:2,name:"Survey register",description:"Count field observations and preserve samples",category:"Utilities",permissions:[],
  collections:[{id:"samples",label:"Samples",fields:[{key:"label",label:"Label",type:"text"},{key:"amount",label:"Amount",type:"number"}]}],
  screens:[
    {id:"home",title:"Counts",blocks:[{id:"observed",label:"Observations",type:"counter",step:2}]},
    {id:"time",title:"Timing",blocks:[{id:"clock",label:"Session",type:"timer",duration:60}]},
    {id:"save",title:"Save",blocks:[{id:"sample_form",label:"Sample",type:"recordForm",collectionId:"samples"}]},
    {id:"list",title:"History",blocks:[{id:"sample_list",label:"Samples",type:"collectionList",collectionId:"samples"}]},
  ],
});
const pause=()=>new Promise(resolve=>setTimeout(resolve,10));

test("real installed SDK validates six-container graphical layout and static input ownership",()=>{
  const page=capturePageWithMenu("fallback",undefined,true);
  const model=new CreateStartUpPageContainer({...page,menuObject:undefined,textObject:page.textObject.map(t=>new TextContainerProperty(t)),
    imageObject:page.imageObject!.map(t=>new ImageContainerProperty(t))});
  assert.equal(validateEvenHubPageContainer(model).valid,true);
});

test("image painter sends only changed tiles, stops stale transfers, and retries failed tiles",async()=>{
  const sent:number[]=[];let fail=false;
  const make=(i:number,key:string):HudTile=>({containerID:i,containerName:`tile${i}`,imageData:[137,80,78,71],key});
  const painter=createHudPainter(async(tile:HudTile)=>{sent.push(tile.containerID);return !fail;},
    async(svg:string)=>[make(3,"constant"),make(4,svg)]);
  assert.equal(await painter("","one"),true);assert.deepEqual(sent,[3,4]);
  await painter("","one");assert.deepEqual(sent,[3,4]);
  await painter("","two");assert.deepEqual(sent,[3,4,4]);
  await painter("","stale",()=>false);assert.deepEqual(sent,[3,4,4]);
  fail=true;assert.equal(await painter("","three"),false);
  fail=false;assert.equal(await painter("","three"),true);assert.deepEqual(sent,[3,4,4,4,4]);
});

test("bridge image/storage/text calls serialize across callers and recover after a rejection",async()=>{
  const bridge={},order:string[]=[];let active=0,maximum=0;
  const work=(name:string,fail=false)=>queueHudBridge(bridge,async()=>{
    active++;maximum=Math.max(maximum,active);order.push(name);await pause();active--;if(fail)throw new Error("fixture");return name;});
  const results=await Promise.allSettled([work("image"),work("storage",true),work("text")]);
  assert.deepEqual(order,["image","storage","text"]);assert.equal(maximum,1);assert.equal(results[1]!.status,"rejected");assert.equal(results[2]!.status,"fulfilled");
});

test("official simulator embedded transport and actual SDK deliver source-only clicks into Studio actions",async()=>{
  const require=createRequire(import.meta.url);
  const simRequire=createRequire(require.resolve("@evenrealities/evenhub-simulator/bin/index.js"));
  const executable=process.platform==="win32"?"evenhub-simulator.exe":"evenhub-simulator";
  const native=await readFile(simRequire.resolve(`@evenrealities/sim-${process.platform}-${process.arch}/bin/${executable}`));
  const start=native.indexOf("// Create channel for events from Rust backend");
  const endMarker="window.flutter_inappwebview = flutterBridge;";
  const end=native.indexOf(endMarker,start);
  assert.ok(start>=0&&end>start,"inspect the actual shipped native bootstrap, never silently substitute a guessed transport");
  const bootstrap=native.subarray(start,end+endMarker.length).toString("utf8");
  assert.match(bootstrap,/data: \[eventType, data\]/);
  let channel:{onmessage:(event:unknown)=>void}|undefined;
  const wire:Array<{method:string;data:any}>=[];
  let nativePage=false;
  const window=Object.assign(new EventTarget(),{setTimeout,clearTimeout,setInterval,clearInterval,
    __TAURI__:{core:{
      Channel:class {onmessage!: (event:unknown)=>void;constructor(){channel=this;}},
      async invoke(command:string,args:any){
        if(command==="subscribe_events")return;
        assert.equal(command,"even_app_message");
        const message=args.arg;wire.push(message);
        if(message.method==="createStartUpPageContainer"){nativePage=true;return 0;}
        if(message.method==="rebuildPageContainer")nativePage=true;
        if(message.method==="textContainerUpgrade")assert.equal(nativePage,true,"real SDK must never write after native shutdown");
        if(message.method==="shutDownPageContainer"){assert.equal(message.data.exitMode,1);nativePage=false;}
        return true;
      },
    }},
  });
  const compiled=await build({entryPoints:[join(root,"artifacts/manifest/src/lib/even-bridge.ts")],
    bundle:true,format:"iife",globalName:"StudioBridge",platform:"browser",write:false});
  const context=vm.createContext({window,document:{readyState:"complete",addEventListener(){}},
    Event,CustomEvent,EventTarget,crypto:webcrypto,setTimeout,clearTimeout,setInterval,clearInterval,
    console:{log(){},info(){},warn(){},error(){}},structuredClone});
  vm.runInContext(bootstrap,context);
  vm.runInContext(compiled.outputFiles[0]!.text,context);
  const trace=createHudTrace();
  let records=initializeRecords(spec),saved="",pending:Promise<unknown>=Promise.resolve(),session:any;
  let holdAction=false,releaseAction:(()=>void)|undefined;
  const controller=createHudController({spec:()=>spec,records:()=>records,trace:trace.add,exit:()=>session.exit(),
    changed:()=>{if(session&&!controller.view().closing)void session.update(undefined,undefined,controller.view().text);},
    execute:async input=>{
      if(holdAction){holdAction=false;await new Promise<void>(r=>releaseAction=r);}
      records=applyAction(spec,records,input);saved=JSON.stringify(records);
    }});
  session=await (context.StudioBridge as any).connectEven(spec,()=>records,
    (kind:any)=>{pending=controller.gesture(kind)},undefined,{trace:trace.add,onMenuItem:(id:number)=>{controller.menuItem(id)}});
  assert.ok(channel);session.diagnose();
  const registered=wire.find(m=>m.method==="createStartUpPageContainer")!.data;
  assert.equal(validateEvenHubPageContainer(registered).valid,true,"official SDK model and page validation accept registered menu");
  assert.equal(validateEvenHubPageContainerMenu(registered).valid,true);
  assert.deepEqual(Array.from(registered.menuObject.menuItems,(item:any)=>item.itemName),["Counts","Timing","Save","History"]);
  // Executes the exact official Channel callback -> host entrypoint -> SDK
  // CustomEvent -> real onEvenHubEvent subscription. Native Rust injection
  // and graphical rendering are NOT simulated or claimed by this test.
  channel!.onmessage({SysEvent:{eventSource:1,privateText:"DO_NOT_COPY"}});
  await pending;await pause();
  assert.equal(records.observed,2);assert.equal(JSON.parse(saved).observed,2);
  assert.ok(wire.some(m=>m.method==="textContainerUpgrade"&&m.data.containerID===2&&/Observations: 2/.test(m.data.content)));
  assert.match(trace.json(),/transport.received/);assert.match(trace.json(),/sdk.received/);
  assert.match(trace.json(),/dispatch.complete/);assert.match(trace.json(),/"afterValue": 2/);
  assert.ok(JSON.parse(trace.json()).some((entry:any)=>entry.stage==="subscription.check"&&
    entry.sdkSubscription===true&&entry.rawHookCurrent===true&&entry.bridgeMatches===true));
  assert.doesNotMatch(trace.json(),/DO_NOT_COPY/);
  const recordsBeforeMenu=JSON.stringify(records);
  const timeItem=registered.menuObject.menuItems.find((item:any)=>item.itemName==="Timing");
  channel!.onmessage({MenuItemClickEvent:{itemID:timeItem.itemID}});await pause();
  assert.equal(controller.view().screenId,"time");assert.equal(controller.view().focus,0);
  assert.equal(JSON.stringify(records),recordsBeforeMenu,"menu navigation preserves saved app data");
  assert.match(trace.json(),/menu\.selection/);
  const countsItem=registered.menuObject.menuItems.find((item:any)=>item.itemName==="Counts");
  channel!.onmessage({MenuItemClickEvent:{itemID:countsItem.itemID}});await pause();
  channel!.onmessage({TextEvent:{containerID:1,eventType:2}});await pending;
  channel!.onmessage({SysEvent:{eventSource:2}});await pending;await pause();
  assert.equal(records.observed,0,"ring source-only click activates the selected decrement");
  channel!.onmessage({SysEvent:{eventType:4}});await pause();assert.equal(records.observed,0);
  // Repeat the reported burst/save/exit race through the actual shipped JS
  // transport and SDK, not just a direct synthetic controller callback.
  channel!.onmessage({TextEvent:{containerID:1,eventType:1}});await pending;
  holdAction=true;
  for(let i=0;i<3;i++)channel!.onmessage({SysEvent:{eventSource:1}});
  channel!.onmessage({SysEvent:{eventType:3,eventSource:1}});
  await pause();assert.equal(wire.some(m=>m.method==="shutDownPageContainer"),false);
  assert.ok(releaseAction);releaseAction();await pending;
  assert.equal(records.observed,6);assert.equal(JSON.parse(saved).observed,6);
  assert.ok(wire.some(m=>m.method==="shutDownPageContainer"));
  assert.equal(wire.find(m=>m.method==="shutDownPageContainer")?.data.exitMode,1,"mandatory official root system-confirmation mode");
  session.disconnect();
  channel!.onmessage({SysEvent:{eventSource:1}});await pause();assert.equal(records.observed,6);
  console.log(`Official simulator 0.9.5 embedded transport SHA256 ${createHash("sha256").update(bootstrap).digest("hex")}; executed with SDK 0.0.16, not a native GUI pass`);
});

test("official SDK parser normalizes real envelope variants including system click 0",()=>{
  for(const payload of [
    {type:"sysEvent",jsonData:{eventType:0,eventSource:2}},
    {type:"sys_event",data:{Event_Type:"CLICK_EVENT",EventSource:1}},
    ["text_event",{Container_ID:1,Event_Type:0}],
    {type:"listEvent",jsonData:{eventType:0,currentSelectItemIndex:0}},
  ]) assert.equal(decodeEvenGesture(evenHubEventFromJson(payload)),"click");
  for(const type of [OsEventTypeList.FOREGROUND_ENTER_EVENT,OsEventTypeList.LONG_PRESS_EVENT,OsEventTypeList.IMU_DATA_REPORT])
    assert.equal(decodeEvenGesture(evenHubEventFromJson({type:"sysEvent",jsonData:{eventType:type}})),null);
  assert.equal(decodeEvenGesture(evenHubEventFromJson({type:"textEvent",jsonData:{eventType:"NOT_A_GESTURE"}})),null);
});

test("official SDK normalizes custom menu selection separately from touch and host foreground events",()=>{
  const event=evenHubEventFromJson(["menuItemClickEvent",{itemID:17}]);
  assert.equal(event.menuItemClickEvent?.itemID,17);
  assert.equal(decodeEvenGesture(event),null,"a menu selection is not a click gesture");
  assert.equal(decodeEvenGesture(evenHubEventFromJson({type:"sysEvent",jsonData:{eventType:OsEventTypeList.FOREGROUND_ENTER_EVENT}})),null);
  assert.equal(decodeEvenGesture(evenHubEventFromJson({type:"sysEvent",jsonData:{eventType:OsEventTypeList.FOREGROUND_EXIT_EVENT}})),null);
});

test("installed official SDK enforces the documented ten-item, nonzero-uint32 and 32-byte menu limits",()=>{
  const base=(menuItems:any[])=>({menuObject:{menuItems}});
  const item=(itemID:number,itemName="Screen")=>({itemID,itemName});
  assert.equal(validateEvenHubPageContainerMenu(base(Array.from({length:10},(_,i)=>item(i+1)))).valid,true);
  const tooMany=validateEvenHubPageContainerMenu(base(Array.from({length:11},(_,i)=>item(i+1))));
  assert.equal(tooMany.valid,false);assert.equal(tooMany.code,"TOO_MANY_MENU_ITEMS");
  assert.equal(validateEvenHubPageContainerMenu(base([item(0)])).valid,false);
  assert.equal(validateEvenHubPageContainerMenu(base([item(1,"X".repeat(33))])).valid,false);
  assert.equal(validateEvenHubPageContainerMenu(base([item(1),item(1)])).valid,false);
});

test("actual Studio SDK adapter dispatches a system click and serializes post-action HUD upgrades",async()=>{
  const compiled=await build({entryPoints:[join(root,"artifacts/manifest/src/lib/even-bridge.ts")],
    bundle:true,format:"esm",platform:"node",write:false});
  const {connectEven}=await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0]!.text).toString("base64")}`);
  let listener:((event:unknown)=>void)|undefined,removed=false;
  const upgraded:string[]=[];let active=0,maxActive=0,records=initializeRecords(spec),captureId=0,starts=0,rebuilds=0;
  const register=(page:any)=>{
    // Actual official SDK models, serialized as they cross the host boundary.
    const wire=page.toJson();
    assert.equal(wire.containerTotalNum,2);
    assert.deepEqual(wire.textObject.map((t:any)=>[t.containerID,t.isEventCapture]),[[1,1],[2,0]]);
    assert.equal(validateEvenHubPageContainer(wire).valid,true);
    assert.equal(wire.menuObject.menuItems.length,4);
    captureId=1;
  };
  const fixture={
    async createStartUpPageContainer(page:any){starts++;assert.equal(starts,1);assert.ok(listener);register(page);return 0;},
    async rebuildPageContainer(page:any){rebuilds++;register(page);return true;},
    onEvenHubEvent(cb:(event:unknown)=>void){listener=cb;return()=>{removed=true;listener=undefined;};},
    async textContainerUpgrade(update:any){
      const wire=update.toJson();assert.equal(wire.containerID,2);assert.equal(wire.containerName,"manifest-hud");
      assert.notEqual(wire.containerID,captureId,"never replace the event-capturing text object");
      active++;maxActive=Math.max(maxActive,active);await pause();upgraded.push(wire.content);active--;return true;
    },
    async shutDownPageContainer(){return true;},
  };
  let currentSpec=spec;
  const controller=createHudController({spec:()=>currentSpec,records:()=>records,changed:()=>{},exit:()=>{},
    execute:input=>{records=applyAction(spec,records,input)}});
  const session=await connectEven(currentSpec,()=>records,(kind:any)=>{void controller.gesture(kind)},async()=>fixture,
    {onMenuItem:(itemID:number)=>{controller.menuItem(itemID)}});
  assert.equal(captureId,1);
  const menu=createScreenMenu(spec);
  const timing=menu.menuObject.menuItems.find(item=>menu.screenByItemId.get(item.itemID)==="time")!;
  listener!(evenHubEventFromJson({type:"menuItemClickEvent",jsonData:{itemID:timing.itemID}}));
  assert.equal(controller.view().screenId,"time");assert.equal(controller.view().focus,0);
  listener!(evenHubEventFromJson({type:"menuItemClickEvent",jsonData:{itemID:menu.menuObject.menuItems.find(item=>item.itemName==="Counts")!.itemID}}));
  assert.equal(controller.view().screenId,"home");
  listener!(evenHubEventFromJson({type:"textEvent",jsonData:{containerID:captureId,eventType:0}}));
  await pause();
  assert.equal(records.observed,2);
  const first=session.update("home",undefined,"older frame");
  const second=session.update("home",undefined,controller.view().text);
  await Promise.all([first,second]);
  assert.equal(maxActive,1);assert.match(upgraded.at(-1)!,/Observations: 2/);
  await session.register();assert.equal(rebuilds,1);
  session.disconnect();assert.equal(removed,true);
  currentSpec=AppSpecSchema.parse({...spec,screens:spec.screens.map(screen=>({...screen,title:`Edited ${screen.title}`}))});
  const next=await connectEven(currentSpec,()=>records,()=>{},async()=>fixture);
  assert.equal(starts,1);assert.equal(rebuilds,2);next.disconnect();
});

test("fresh official export executes SDK events, save/undo, navigation, persistence and reload with shared parity",async()=>{
  const owner=`hud-fixture-${randomUUID()}`;
  await buildRelease({id:randomUUID(),ownerId:owner,spec,version:1} as unknown as Parameters<typeof buildRelease>[0]);
  const cache=[...downloadCache.values()].find(v=>v.ownerId===owner)!;
  assert.ok(cache.ehpk);assert.ok((await stat(cache.ehpk!)).size>0,"official pack produced an actual .ehpk");
  const source=join(dirname(cache.source),"source");
  assert.match(await readFile(join(source,"src/main.ts"),"utf8"),/controller.event\(event\)/);
  assert.match(await readFile(join(source,"src/hud-menu.ts"),"utf8"),/createScreenMenu/);
  assert.match(await readFile(join(source,"src/hud-visual.ts"),"utf8"),/buildHudVisual/);
  assert.doesNotMatch(await readFile(join(source,"src/hud-visual.ts"),"utf8"),/from "\.\/index.ts"/);
  assert.match(await readFile(join(source,"src/hud-raster.ts"),"utf8"),/rasterizeHudSvg/);
  assert.match(await readFile(join(source,"src/main.ts"),"utf8"),/frame\.visual\.svg/);
  assert.match(await readFile(join(source,"HUD-DESIGN.md"),"utf8"),/not proof of simulator or physical/);
  assert.doesNotMatch(await readFile(join(source,"src/hud-interaction.ts"),"utf8"),/from "\.\/index.ts"/);
  const fixtureSdk=`
    export const waitForEvenAppBridge=async()=>globalThis.__fixture;
    export class TextContainerProperty{constructor(v){Object.assign(this,v)}}
    export class TextContainerUpgrade{constructor(v){Object.assign(this,v)}}
    export class ImageContainerProperty{constructor(v){Object.assign(this,v)}}
    export class ImageRawDataUpdate{constructor(v){Object.assign(this,v)}}
    export const ImageRawDataUpdateResult={isSuccess:r=>r===0||r==="success"};
    export class CreateStartUpPageContainer{constructor(v){Object.assign(this,v)}}
    export class RebuildPageContainer{constructor(v){Object.assign(this,v)}}
    export class MenuContainerProperty{constructor(v){Object.assign(this,v)}}
    export class MenuItemProperty{constructor(v){Object.assign(this,v)}}
    export const OsEventTypeList={CLICK_EVENT:0,SCROLL_TOP_EVENT:1,SCROLL_BOTTOM_EVENT:2,DOUBLE_CLICK_EVENT:3};
  `;
  const compiled=await build({entryPoints:[join(source,"src/main.ts")],bundle:true,format:"iife",platform:"browser",write:false,
    nodePaths:[join(root,"artifacts/api-server/node_modules")],
    plugins:[{name:"fixture-sdk",setup(b){
      b.onResolve({filter:/^@evenrealities\/even_hub_sdk$/},()=>({path:"sdk",namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:fixtureSdk,loader:"js"}));
    }}]});
  const storage=new Map<string,string>();let now=1000;
  async function launch(hosted=true){
    const {document}=parseHTML('<html><body><div id="app"></div><pre id="hud"></pre><p id="status"></p><div id="warnings"></div><div id="controls"></div><button id="connect"></button></body></html>');
    let listener:((event:unknown)=>Promise<unknown>|void)|undefined,lastFrame="",tick:(()=>unknown)|undefined;
    let captureId=0,starts=0,rebuilds=0,exits=0,dead=false,holdSave=false,releaseSave:(()=>void)|undefined;
    let registeredMenu:any[]=[];
    const register=(page:any)=>{
      assert.equal(page.containerTotalNum,2);
      assert.deepEqual(Array.from(page.textObject,(t:any)=>[t.containerID,t.isEventCapture]),[[1,1],[2,0]]);
      captureId=1;
      dead=false;
      registeredMenu=Array.from(page.menuObject?.menuItems??[],(item:any)=>({itemID:item.itemID,itemName:item.itemName}));
      assert.equal(registeredMenu.length,4);
      assert.equal(validateEvenHubPageContainerMenu({menuObject:{menuItems:registeredMenu}}).valid,true);
    };
    const fixture={
      async getLocalStorage(){return null},async setLocalStorage(){if(holdSave){holdSave=false;await new Promise<void>(r=>releaseSave=r);}return true},
      async createStartUpPageContainer(page:any){starts++;assert.equal(starts,1);assert.ok(listener);register(page);return 0},
      async rebuildPageContainer(page:any){rebuilds++;register(page);return true},
      async shutDownPageContainer(mode:number){assert.equal(mode,1);exits++;dead=true;captureId=0;return true},
      async textContainerUpgrade(update:{content:string;containerID:number;containerName:string}){
        if(update.containerID===captureId)captureId=0; // Deliberate replacement-host fault injection.
        assert.equal(update.containerID,2);assert.equal(update.containerName,"manifest-hud");
        assert.equal(dead,false,"no post-shutdown HUD writes");
        lastFrame=update.content;return true;
      },
      onEvenHubEvent(cb:typeof listener){listener=cb;return()=>{listener=undefined}},
    };
    const context=vm.createContext({document,window:document.defaultView,__fixture:fixture,crypto:webcrypto,console,structuredClone,
      localStorage:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>storage.set(key,value)},
      Date:class extends Date{static now(){return now}},setTimeout,clearTimeout,AbortController,
      setInterval:(fn:()=>unknown)=>{tick=fn;return 1},clearInterval:()=>{},confirm:()=>true});
    if(hosted)(document.defaultView as any).flutter_inappwebview={callHandler(){}};
    vm.runInContext(compiled.outputFiles[0]!.text,context);
    await pause();assert.equal(Boolean(listener),hosted,"Only official-host fixtures may subscribe");
    return {
      document,get frame(){return lastFrame},get records(){return JSON.parse([...storage.values()][0]??"{}")},
      get registration(){return {captureId,starts,rebuilds}},
      get menu(){return registeredMenu},
      get exits(){return exits},get subscribed(){return Boolean(listener)},
      holdSave(){holdSave=true},releaseSave(){assert.ok(releaseSave);releaseSave();},
      inject(type:number){listener?.(evenHubEventFromJson({type:"sysEvent",jsonData:{eventType:type,eventSource:1}}));},
      async reconnect(){await (document.getElementById("connect") as any).onclick();await pause();},
      async reregister(){captureId=0;await (document.getElementById("register-input") as any).onclick();await pause();},
      async event(type:number){
        assert.equal(captureId,1,"native-style input requires an active event container");
        listener!(evenHubEventFromJson({type:"textEvent",jsonData:{containerID:captureId,eventType:type}}));await pause();
      },
      async sourceClick(){
        assert.equal(captureId,1);
        listener!(evenHubEventFromJson({type:"sysEvent",jsonData:{eventSource:1}}));await pause();
      },
      async menuSelect(name:string){
        const item=registeredMenu.find(entry=>entry.itemName===name);assert.ok(item,`missing native menu shortcut ${name}`);
        listener!(evenHubEventFromJson(["menuItemClickEvent",{itemID:item.itemID}]));await pause();
      },
      async screen(name:string){const button=[...document.querySelectorAll("nav button")].find(b=>b.textContent?.includes(name));assert.ok(button);(button as any).onclick();await pause();},
      async tick(){tick?.();await pause();},
    };
  }
  const browser=await launch(false);
  assert.equal(browser.registration.starts,0,"ordinary browser must never call SDK startup");
  assert.equal(browser.subscribed,false);
  assert.match(browser.document.getElementById("status")!.textContent!,/Browser preview.*official Even app or simulator/);
  const live=await launch();
  assert.match(live.document.getElementById("capture-diagnostic")!.textContent!,/registration startup result 0/);
  await live.sourceClick();assert.equal(live.records.observed,2);assert.match(live.frame,/Observations: 2/);
  const beforeExplore=JSON.stringify(live.records);
  const explore=[...live.document.querySelectorAll("button")].find((b:any)=>b.textContent==="Explore this screen's data") as any;
  assert.ok(explore,"standalone exposes shared semantic data view");
  explore.click();await pause();
  await live.event(0);assert.match(live.frame,/DETAILS/);
  assert.equal(JSON.stringify(live.records),beforeExplore,"overlay click never increments underlying counter");
  await live.event(0);await live.event(2);await live.event(0);
  assert.equal(JSON.stringify(live.records),beforeExplore,"closing overlay preserves data and focus");
  assert.match(live.frame,/Observations: 2/);
  assert.match((live.document.getElementById("hud-trace-output") as any).value,/dispatch.complete/);
  const savedBeforeMenu=JSON.stringify(live.records);
  await live.menuSelect("Timing");assert.match(live.frame,/TIMING/);
  assert.equal(JSON.stringify(live.records),savedBeforeMenu);
  await live.menuSelect("Counts");assert.match(live.frame,/COUNTS/);
  await live.screen("Timing");await live.event(0);
  now=6000;await live.tick();assert.match(live.frame,/Session: 00:55/);
  await live.event(0);now=10000;await live.tick();assert.match(live.frame,/Session: 00:55/);
  assert.equal(live.document.getElementById("timer-toggle-clock")?.textContent,"Resume");
  await live.event(2);assert.match(live.frame,/Reset Session/);
  await live.event(0);assert.equal(live.records.clock.remaining,55,"first reset press only arms confirmation");
  await live.event(0);assert.equal(live.records.clock.remaining,60);
  assert.equal(live.records.clock.startedAt,null);
  assert.equal(live.document.getElementById("timer-toggle-clock")?.textContent,"Start");
  await live.event(1);assert.match(live.frame,/Start Session/);
  await live.screen("Save");await live.event(0);assert.match(live.frame,/companion/i);
  const inputs=[...live.document.querySelectorAll("section form input")] as any[];
  inputs[0].value="Unfamiliar mineral";inputs[1].value="7";
  inputs[1].dispatchEvent(new (live.document.defaultView!.Event)("input",{bubbles:true}));
  await live.event(0);
  assert.equal(live.records.__manifestCollections.samples[0].amount,7);
  await live.event(0);assert.equal(live.records.__manifestCollections.samples.length,1);
  await live.event(2);assert.match(live.frame,/Undo last action/);
  await live.event(0);assert.equal(live.records.__manifestCollections.samples.length,0);
  const reload=await launch();assert.equal(reload.records.observed,2);
  assert.match(reload.frame,/Observations: 2/);
  await reload.reregister();assert.equal(reload.registration.rebuilds,1);
  await reload.reconnect();assert.equal(reload.registration.starts,1);assert.equal(reload.registration.rebuilds,2);
  assert.deepEqual(reload.menu,live.menu,"custom menu is preserved on host reconnect/rebuild");
  await reload.event(0);assert.equal(reload.records.observed,4);
  assert.match(reload.document.getElementById("capture-diagnostic")!.textContent!,/received 1/);
  reload.holdSave();
  reload.inject(0);reload.inject(0);reload.inject(0);reload.inject(3);
  await pause();assert.equal(reload.exits,0,"exit must wait for accepted writes");
  reload.releaseSave();await pause();
  assert.equal(reload.records.observed,10,"all three accepted increments persisted exactly once");
  assert.equal(reload.exits,1);assert.equal(reload.registration.captureId,0);assert.equal(reload.subscribed,false);
  await reload.tick(); // A foreground timer tick cannot send a frame to the dead page.
  await reload.reconnect();assert.equal(reload.registration.captureId,1);
  await reload.event(0);assert.equal(reload.records.observed,12);
  const restarted=await launch();assert.equal(restarted.records.observed,12);
  assert.ok(restarted.frame.split("\n").length<=9);
  console.log(`HUD parity official package: ${cache.ehpk}`);
});
