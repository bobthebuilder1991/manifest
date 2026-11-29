import test from "node:test";
import assert from "node:assert/strict";
import {
  AppSpecSchema, initializeRecords, applyAction, createHudController, decodeEvenGesture,
  createPresentationController, calendarPresentationModel, presentationForScreen, renderSemanticPresentation,
  eventDate, eventTime, eventDuration, type SemanticPresentation,
} from "./index.ts";

function agenda(n: number): SemanticPresentation {
  return { kind:"agenda",title:"Authorized agenda",timeZone:"America/New_York",source:"Google Calendar",
    events:Array.from({length:n},(_,i)=>({id:`e${i}`,title:`Event ${i}`,
      start:new Date(Date.UTC(2026,10,30,15,i)).toISOString(),end:new Date(Date.UTC(2026,10,30,15,i+15)).toISOString()})) };
}
for (const n of [0,1,3,67]) test(`agenda ${n} events: every record selectable, paginated details and explicit close`,()=>{
  const input=agenda(n),before=structuredClone(input),controller=createPresentationController(input);
  if(n===0)assert.match(controller.view().text,/No events/);
  for(let i=0;i<n;i++){
    assert.equal(controller.view().event?.id,`e${i}`);
    assert.equal(controller.gesture("click"),"changed");
    assert.equal(controller.view().mode,"details");
    assert.ok(controller.view().detailLines.length<=6);
    controller.gesture("click");controller.gesture("down");
  }
  assert.equal(controller.gesture("click"),"close");
  assert.deepEqual(input,before);
});
test("long titles, Unicode and metadata are fully reachable in both SVG and native-text detail pages",()=>{
  const model=agenda(1),title="W界😀".repeat(80)+" FINAL TITLE";
  Object.assign(model.events![0]!,{title,location:"Room <A>",description:"Detailed notes ".repeat(100)+" LAST DETAIL"});
  const c=createPresentationController(model);c.gesture("click");
  const lines:string[]=[];
  const pages=c.view().detailPages;
  for(let i=0;i<pages;i++){
    const view=c.view();lines.push(...view.detailLines);
    assert.ok(view.detailLines.every(l=>Array.from(l).length<=26));
    const visual=renderSemanticPresentation(view);
    assert.ok(visual.svg.includes('width="576"'));
    assert.equal(visual.svg.includes("+2 more lines"),false);
    for(const l of view.detailLines)assert.ok(view.text.includes(l));
    c.gesture("down");
  }
  const full=lines.join("").replace(/\s/g,"");
  assert.ok(full.includes(title.replace(/\s/g,"")));
  assert.ok(full.includes("LASTDETAIL"));
});
test("all-day civil dates do not shift with timezone; timed entries sort by actual instant",()=>{
  const c=createPresentationController({kind:"agenda",title:"Dates",timeZone:"America/New_York",events:[
    {id:"later",title:"Later",start:"2026-11-29T23:00:00-05:00"},
    {id:"earlier",title:"Earlier",start:"2026-11-30T01:00:00Z"},
    {id:"all",title:"All day",start:"2026-11-29",end:"2026-11-30",allDay:true},
  ]});
  assert.deepEqual(c.view().presentation.events!.map(e=>e.id),["all","earlier","later"]);
  const e=c.view().event!;
  assert.match(eventDate(e,"Pacific/Honolulu"),/Nov 29/);
  assert.equal(eventTime(e,"Pacific/Honolulu"),"All day");
  assert.equal(eventDuration(e),"All day");
});
test("created confirmation has distinct saved evidence, view agenda is a read intent, pagination preserves IDs",()=>{
  const model=calendarPresentationModel({kind:"eventCreated",timeZone:"UTC",verifiedSaved:true,
    events:[{id:"actual",summary:"A real provider response fixture",start:"2026-11-30T10:00:00Z",end:"2026-11-30T10:15:00Z"}]});
  const c=createPresentationController(model);
  assert.equal(c.view().presentation.verifiedSaved,true);
  assert.equal(c.gesture("click"),"viewAgenda");
  assert.equal(c.view().presentation.kind,"confirmation","no fabricated agenda loaded");
  c.replace({...agenda(3),nextPageToken:"opaque"});
  for(let i=0;i<3;i++)c.gesture("down");
  assert.equal(c.gesture("click"),"loadMore");
  c.replace({...agenda(5),selectedId:"e3"});
  assert.equal(c.view().event!.id,"e3");
  assert.equal(c.view().presentation.events!.length,5);
});
test("official SDK gesture shapes route to overlay without mutations; close preserves app focus and double passes to host",async()=>{
  const spec=AppSpecSchema.parse({schemaVersion:1,name:"Novel",description:"A generic observation tool",category:"Utilities",permissions:[],screens:[
    {id:"home",title:"Measurements",blocks:[{id:"count",type:"counter",label:"Count"}]},
  ]});
  const records=initializeRecords(spec);let actions=0;
  const app=createHudController({spec:()=>spec,records:()=>records,execute:async()=>{actions++;},changed:()=>{}});
  const before=structuredClone(records),focus=app.view().focusLabel;
  const overlay=createPresentationController(agenda(3));
  for(const event of [{textEvent:{eventType:2}},{textEvent:{eventType:0}},{textEvent:{eventType:1}}]){
    const gesture=decodeEvenGesture(event)!;overlay.gesture(gesture);
  }
  assert.equal(actions,0);assert.deepEqual(records,before);assert.equal(app.view().focusLabel,focus);
  assert.equal(overlay.gesture("double"),"hostDouble");
});
test("unrelated typed records choose profile/list/agenda/checklist/metrics without app-name rules or schema edits",()=>{
  const base={schemaVersion:1,name:"Independent",description:"Unfamiliar structured records",category:"Utilities",permissions:[],collections:[
    {id:"people",label:"People",fields:[{key:"name",label:"Name",type:"text"},{key:"email",label:"Email",type:"text"}]},
  ],screens:[{id:"home",title:"Directory",blocks:[{id:"people_list",label:"Directory",type:"collectionList",collectionId:"people"}]}]};
  const spec=AppSpecSchema.parse(base);let records=initializeRecords(spec);
  records=applyAction(spec,records,{action:"recordCreate",collectionId:"people",values:{name:"Fictional person",email:"mock@example.test"}});
  const snapshot=structuredClone(records);
  assert.equal(presentationForScreen(spec,records,"home")!.kind,"profile");
  records=applyAction(spec,records,{action:"recordCreate",collectionId:"people",values:{name:"Another fixture",email:"other@example.test"}});
  assert.equal(presentationForScreen(spec,records,"home")!.kind,"list");
  assert.equal(snapshot.__manifestCollections.people.length,1);
  assert.deepEqual(spec,AppSpecSchema.parse(base));
});
