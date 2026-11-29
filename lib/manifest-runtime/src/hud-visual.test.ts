import test from "node:test";
import assert from "node:assert/strict";
import {AppSpecSchema,initializeRecords,applyAction,createHudController,buildHudVisual,visualFromText} from "./index.ts";
import {capturePageWithMenu,openCaptureSession,type CaptureHost,type CapturePage,type CaptureDiagnostic} from "./even-capture.ts";

const spec=AppSpecSchema.parse({schemaVersion:2,name:"Field lab",description:"Measurement tools",category:"Utilities",permissions:[],
  screens:[{id:"measure",title:"Measurements",blocks:[
    {id:"left",type:"counter",label:"Station west",initial:24},{id:"right",type:"counter",label:"Station east",initial:18},
    {id:"faults",type:"counter",label:"Flags",initial:3}]},
  {id:"clock_screen",title:"Observation",blocks:[{id:"clock",type:"timer",label:"Observation window",duration:600}]},
  {id:"checks_screen",title:"Inspection",blocks:[{id:"checks",type:"checklist",label:"Safety review",items:["Valves sealed","Pressure checked","Record sample"]}]}]});

test("visual metrics use actual values, preserve records, and follow stable screen/action IDs",()=>{
  const records=initializeRecords(spec,{left:31,right:7}),snapshot=JSON.stringify(records);
  const visual=buildHudVisual(spec,records,"measure",{focusLabel:"Station west +",focusIndex:0,focusCount:7,focusBlockId:"left"});
  assert.equal(visual.layout,"metrics");assert.match(visual.svg,/>31<\/text>/);assert.match(visual.svg,/>7<\/text>/);
  assert.match(visual.description,/Station west: 31/);assert.match(visual.description,/Selected action 1\/7: Station west \+/);
  assert.equal(visual.width,576);assert.equal(visual.height,288);assert.equal(JSON.stringify(records),snapshot);
  assert.equal(visual.key,buildHudVisual(spec,records,"measure",{focusLabel:"Station west +",focusIndex:0,focusCount:7,focusBlockId:"left"}).key);
});

test("timer scene uses real duration and current remaining time; labels remain controller-owned",()=>{
  let records=initializeRecords(spec,{}),now=10000;
  const controller=createHudController({spec:()=>spec,records:()=>records,now:()=>now,changed:()=>{},exit:()=>{},
    execute:async action=>{records=applyAction(spec,records,action,now);}});
  controller.menuItem(2);
  const first=buildHudVisual(spec,records,"clock_screen",{now});
  assert.equal(first.layout,"timer");assert.match(first.svg,/>10:00</);
  records=applyAction(spec,records,{blockId:"clock",action:"start"},now);
  now+=5000;
  const ticking=buildHudVisual(spec,records,"clock_screen",{now});
  assert.match(ticking.svg,/>09:55</);assert.notEqual(ticking.key,first.key);
});

test("checklist progress is grounded, with no invented percent or trend",()=>{
  const v=buildHudVisual(spec,initializeRecords(spec,{checks:[true,false,false]}),"checks_screen");
  assert.equal(v.layout,"checklist");assert.match(v.description,/1 of 3 done/);assert.match(v.svg,/>1\/3</);
  assert.doesNotMatch(v.description,/growth|trend|improv/i);
});

test("the selected checklist item stays visible even when completed and otherwise below the fold",()=>{
  const many=AppSpecSchema.parse({...spec,screens:[{id:"review",title:"Review",blocks:[
    {id:"steps",type:"checklist",label:"Checks",items:["First","Second","Third","Fourth","Fifth","Selected completed item"]}]}]});
  const visual=buildHudVisual(many,initializeRecords(many,{steps:[false,false,false,false,false,true]}),"review",
    {focusBlockId:"steps",focusItemIndex:5,focusLabel:"Selected completed item",notice:"Review the selected step"});
  assert.match(visual.svg,/>Selected completed item<\/text>/);
  const selected=visual.svg.match(/<text[^>]*>Selected completed item<\/text>/);
  assert.ok(selected?.[0].includes('fill="#83F6A3"'),"selected completed item stays bright on its highlight");
  assert.match(visual.description,/Selected action.*Selected completed item/);assert.match(visual.svg,/\+\d+ more/);
});

test("raster typography is sans-serif with safe readable sizes and escaped proportional long labels",()=>{
  const wide=AppSpecSchema.parse({...spec,screens:[{id:"wide_screen",title:"w".repeat(32),blocks:[
    {id:"wide_counter",type:"counter",label:"WWWW MMMM WWWW MMMM WWWW MMMM WWWW MMMM",initial:12500}]}]});
  const visual=buildHudVisual(wide,initializeRecords(wide,{}),"wide_screen",{focusLabel:"WWWW MMMM WWWW MMMM WWWW MMMM +",focusBlockId:"wide_counter"});
  assert.match(visual.svg,/font-family="[^"]*(?:Arial|sans-serif)/);
  assert.doesNotMatch(visual.svg,/font-family="[^"]*monospace/);
  assert.doesNotMatch(visual.svg,/font-size="(?:[0-9]|1[0-7])"/);
  assert.match(visual.svg,/…/);
  assert.match(visual.description,/WWWW MMMM WWWW MMMM WWWW MMMM WWWW MMMM/);
  assert.doesNotMatch(visual.svg,/[▶⏸↻↶⚠]/u);
});

test("short timer presentation preserves actual start/pause/resume/reset actions, confirmation and other records",async()=>{
  const clockSpec=AppSpecSchema.parse({...spec,screens:[
    {id:"timing",title:"Timing",blocks:[{id:"session_timer",type:"timer",label:"Start 48-Minute Clock",duration:2880}]},
    {id:"other",title:"Other data",blocks:[{id:"observations",type:"counter",label:"Observations",initial:7}]}]});
  const definition=JSON.stringify(clockSpec),actions:string[]=[];
  let records=initializeRecords(clockSpec,{}),now=10000;
  const controller=createHudController({spec:()=>clockSpec,records:()=>records,now:()=>now,changed:()=>{},exit:()=>{},
    execute:action=>{actions.push(action.action);records=applyAction(clockSpec,records,action,now);}});
  const first=controller.view();
  assert.match(first.visual.svg,/>Start clock<\/text>/);
  assert.match(first.focusLabel!,/^Start /);
  assert.match(first.text,/Click: act/,"native text fallback stays unchanged");
  await controller.gesture("click");now+=5000;
  assert.match(controller.view().visual.svg,/>Pause<\/text>/);
  await controller.gesture("click");
  assert.match(controller.view().visual.svg,/>Resume<\/text>/);
  await controller.gesture("down");
  assert.match(controller.view().visual.svg,/>Reset<\/text>/);
  const count=actions.length;await controller.gesture("click");
  assert.equal(actions.length,count,"first Reset press only confirms");
  assert.ok(controller.view().notice,"reset confirmation remains visible");
  await controller.gesture("click");
  assert.equal(actions.at(-1),"reset");assert.equal(records.session_timer.remaining,2880);
  assert.equal(records.observations,7);assert.equal(JSON.stringify(clockSpec),definition);
});

test("short timer controls still distinguish multiple timers and preserve full accessible selection",()=>{
  const multi=AppSpecSchema.parse({...spec,screens:[{id:"multi",title:"Concurrent tools",blocks:[
    {id:"a_timer",type:"timer",label:"Incubation",duration:120},
    {id:"b_timer",type:"timer",label:"Ventilation",duration:240}]}]});
  const records=initializeRecords(multi,{});
  const a=buildHudVisual(multi,records,"multi",{focusBlockId:"a_timer",focusLabel:"Start Incubation",focusCount:4,focusIndex:0});
  const b=buildHudVisual(multi,records,"multi",{focusBlockId:"b_timer",focusLabel:"Start Ventilation",focusCount:4,focusIndex:2});
  assert.match(a.svg,/Incubation/i);assert.match(b.svg,/Ventilation/i);
  assert.match(a.description,/Selected action 1\/4: Start Incubation/);
  assert.match(b.description,/Selected action 3\/4: Start Ventilation/);
  assert.notEqual(a.key,b.key);
});

test("untrusted and wide labels are escaped; long values retain full accessible descriptions",()=>{
  const hostile=AppSpecSchema.parse({...spec,screens:[{id:"safe",title:"<script>alert(1)</script>",blocks:[
    {id:"note",type:"text",label:"Note",text:'<img src=x onerror="alert(1)"> & 東京の長い案内文 '.repeat(3).slice(0,180)},
  ]}]});
  const v=buildHudVisual(hostile,{});
  assert.doesNotMatch(v.svg,/<script|<img|<foreignObject|href=|<image/);
  assert.match(v.svg,/&lt;/);assert.match(v.description,/<img src=x/);
  assert.doesNotMatch(v.svg,/NaN|Infinity|undefined/);
});

test("fallback preserves full content for accessibility and marks visible overflow honestly",()=>{
  const full=Array.from({length:20},(_,i)=>`Row ${i}: ${i*7}`).join("\n");
  const v=visualFromText(`Notes\n${full}`);
  assert.equal(v.layout,"text");assert.match(v.svg,/\+\d+ more lines/);assert.match(v.description,/Row 19: 133/);
  assert.doesNotMatch(v.svg,/font-size="(?:[0-9]|1[0-7])"/);
  for(const match of v.svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"/g)){
    assert.ok(Number(match[1])>=0&&Number(match[1])<=576);assert.ok(Number(match[2])>0&&Number(match[2])<=280);
  }
});

test("novel collections render real grouped values, negative-value fallback, and readable empty states",()=>{
  const inventory=AppSpecSchema.parse({schemaVersion:2,name:"Supply register",description:"Track supplies",category:"Utilities",permissions:[],
    collections:[{id:"supplies",label:"Supplies",fields:[{key:"kind",label:"Kind",type:"text"},{key:"amount",label:"Amount",type:"number"}]}],
    screens:[{id:"group_screen",title:"Supplies by kind",blocks:[{id:"groups",type:"aggregate",label:"Amount by kind",collectionId:"supplies",aggregate:"sum",aggregateField:"amount",groupBy:"kind"}]},
      {id:"row_screen",title:"Supply list",blocks:[{id:"rows",type:"collectionList",label:"Supplies",collectionId:"supplies",displayFields:["kind","amount"]}]}]});
  const records=initializeRecords(inventory,{__manifestCollections:{supplies:[{id:"a",kind:"Seeds",amount:64},{id:"b",kind:"Containers",amount:44}]}});
  const chart=buildHudVisual(inventory,records,"group_screen");
  assert.equal(chart.layout,"chart");assert.match(chart.description,/Seeds: 64/);assert.match(chart.description,/Containers: 44/);
  assert.match(chart.svg,/>64<\/text>/);assert.match(chart.svg,/>44<\/text>/);
  assert.doesNotMatch(chart.svg,/low stock|reorder|trend/i);
  const list=buildHudVisual(inventory,records,"row_screen");
  assert.equal(list.layout,"list");assert.match(list.description,/Kind Seeds, Amount 64/);
  const negative=buildHudVisual(inventory,initializeRecords(inventory,{__manifestCollections:{supplies:[{id:"a",kind:"Adjustment",amount:-4}]}}),"group_screen");
  assert.match(negative.description,/Adjustment: -4/);assert.doesNotMatch(negative.svg,/<rect[^>]*width="-/);
  const empty=buildHudVisual(inventory,initializeRecords(inventory,{}),"row_screen");
  assert.match(empty.svg,/Nothing here yet/);assert.doesNotMatch(empty.svg,/NaN|Infinity/);
});

test("graphical registration respects actual SDK bounds, all-or-none z-order, menu and one static capture",()=>{
  const menu={menuItems:[{itemName:"Observation",itemID:2}]};
  const page=capturePageWithMenu("fallback",menu,true);
  assert.equal(page.containerTotalNum,6);assert.equal(page.imageObject?.length,4);
  assert.equal(page.textObject.filter(t=>t.isEventCapture===1).length,1);
  assert.equal(page.textObject[0]!.containerID,1);assert.equal(page.textObject[0]!.content," ");
  assert.equal(page.textObject[1]!.content," ");
  assert.deepEqual(page.menuObject,menu);
  const all=[...page.textObject,...page.imageObject!];
  assert.equal(new Set(all.map(t=>t.containerID)).size,6);assert.equal(new Set(all.map(t=>t.zOrderIndex)).size,6);
  for(const tile of page.imageObject!){
    assert.equal(tile.width,288);assert.equal(tile.height,144);
    assert.ok(tile.xPosition+tile.width<=576);assert.ok(tile.yPosition+tile.height<=288);
  }
});

function graphicsHost(){
  const pages:CapturePage[]=[],frames:string[]=[],diagnostics:CaptureDiagnostic[]=[];
  let listener:((event:unknown)=>void)|undefined,fail=false;
  const host:CaptureHost={
    create:async page=>{pages.push(page);return 0;},rebuild:async page=>{pages.push(page);return true;},
    upgrade:async update=>{assert.equal(update.containerID,2);frames.push(update.content);return true;},
    subscribe:cb=>{listener=cb;return()=>{listener=undefined;};},exit:async()=>true,
    paint:async(_text,svg)=>{frames.push(svg??"");return !fail;},
  };
  return {host,key:{},pages,frames,diagnostics,onDiagnostic:(d:CaptureDiagnostic)=>diagnostics.push(d),
    fail:()=>{fail=true;},emit:(e:unknown)=>listener?.(e)};
}
test("graphics failures rebuild a text-only page while retaining capture, shortcuts and input delivery",async()=>{
  const f=graphicsHost(),menu={menuItems:[{itemName:"Inspect",itemID:3}]};let received=0;
  const session=await openCaptureSession({...f,content:"Initial",svg:"scene 1",graphics:true,menuObject:menu,onEvent:()=>{received++;}});
  assert.equal(f.pages[0]!.imageObject?.length,4);
  f.fail();await session.update("Counter: 42","scene 2");f.emit({sysEvent:{eventType:0,eventSource:1}});
  assert.equal(received,1);assert.equal(f.pages.length,2);assert.equal(f.pages[1]!.containerTotalNum,2);
  assert.equal(f.pages[1]!.textObject[0]!.isEventCapture,1);assert.deepEqual(f.pages[1]!.menuObject,menu);
  assert.equal(f.diagnostics.at(-1)!.renderMode,"text");assert.equal(f.diagnostics.at(-1)!.graphicsResult,false);
  await session.update("Counter: 43","scene 3");assert.equal(f.frames.at(-1),"Counter: 43");session.disconnect();
});

test("pending stale frames coalesce without dropping accepted input; exit stops native updates",async()=>{
  const f=graphicsHost();let received=0,release!:()=>void;
  const session=await openCaptureSession({...f,content:"Initial",svg:"scene 1",graphics:true,onEvent:()=>{received++;}});
  f.host.paint=async(_text,svg,isCurrent)=>{await new Promise<void>(resolve=>{release=resolve;});if(isCurrent?.())f.frames.push(svg!);return true;};
  const first=session.update("2","scene 2");await new Promise(resolve=>setImmediate(resolve));
  f.emit({sysEvent:{eventType:0,eventSource:1}});f.emit({sysEvent:{eventType:0,eventSource:1}});
  const latest=session.update("3","scene 3");release();await first;await new Promise(resolve=>setImmediate(resolve));release();await latest;
  assert.equal(received,2);assert.equal(f.frames.includes("scene 2"),false);assert.equal(f.frames.at(-1),"scene 3");
  await session.exit();await assert.rejects(session.update("4","scene 4"),/ended/);assert.equal(f.frames.at(-1),"scene 3");
});

test("rejected graphics startup retries with honest native-text fallback, not extra event containers",async()=>{
  const f=graphicsHost();f.host.create=async page=>{f.pages.push(page);return page.imageObject?1:0;};
  const s=await openCaptureSession({...f,content:"Fallback",svg:"scene",graphics:true,onEvent:()=>{}});
  assert.equal(f.pages.length,2);assert.equal(f.pages[1]!.containerTotalNum,2);
  assert.equal(f.diagnostics.at(-1)!.renderMode,"text");s.disconnect();
});
