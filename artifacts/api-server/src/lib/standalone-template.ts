// Trusted source template. AI output is written to definition.json, never interpolated into executable source.
export const standaloneMain = `
import {AppSpecSchema,applyAction,getBlockValue,isVisible,renderScreen,initializeRecords,activeWarnings,canUndo,queryCollection,hasPendingTimerEffects} from "./runtime";
import definition from "../definition.json";
import manifest from "../app.json";
import {waitForEvenAppBridge,TextContainerProperty,TextContainerUpgrade,CreateStartUpPageContainer,OsEventTypeList} from "@evenrealities/even_hub_sdk";
const spec=AppSpecSchema.parse(definition);
const storageKey="manifest:"+manifest.package_id;
let records={};
let screenIndex=0,focus=0,bridge=null,unsubscribe=null;
try { records=JSON.parse(localStorage.getItem(storageKey)||"{}"); } catch {}
records=initializeRecords(spec,records);
const root=document.getElementById("app");
const status=document.getElementById("status");
const hud=document.getElementById("hud");
let lastText="";
let liveLists=[];
function current(){return spec.screens[screenIndex]}
function blocks(){return current().blocks.filter(b=>isVisible(b,records))}
function targets(){
  return blocks().flatMap(b=>b.type==="checklist"?(b.items||[]).map((v,i)=>({b,index:i,label:v})):
  ["counter","timer","navigation"].includes(b.type)?[{b,label:b.label}]:[]);
}
async function persist(){
  localStorage.setItem(storageKey,JSON.stringify(records));
  if(bridge) await bridge.setLocalStorage(storageKey,JSON.stringify(records));
}
async function act(input){
  try{records=applyAction(spec,records,{actionId:crypto.randomUUID(),...input});await persist();paint();}
  catch(e){status.textContent=e.message;}
}
function button(text,fn){
  const b=document.createElement("button");b.type="button";b.textContent=text;b.onclick=()=>Promise.resolve(fn()).catch(e=>{status.textContent=e.message});return b;
}
function showScreen(id){screenIndex=Math.max(0,spec.screens.findIndex(s=>s.id===id));focus=0;paint()}
function paint(){
  root.replaceChildren();
  liveLists=[];
  document.title=spec.name;
  const h=document.createElement("h1");h.textContent=spec.name;root.append(h);
  if(canUndo(records))root.append(button("Undo last action",()=>act({action:"undo"})));
  const nav=document.createElement("nav");
  spec.screens.forEach((s,i)=>nav.append(button((i===screenIndex?"• ":"")+s.title,()=>showScreen(s.id))));
  root.append(nav);
  for(const b of blocks()){
    const section=document.createElement("section");
    const title=document.createElement("h2");title.textContent=b.label;section.append(title);
    const v=getBlockValue(b,records,Date.now(),spec);
    if(b.type==="text"){const p=document.createElement("p");p.textContent=b.text||"";section.append(p);}
    if(b.type==="counter"){
      const out=document.createElement("output");out.textContent=String(v);section.append(out);
      section.append(button("−",()=>act({blockId:b.id,action:"decrement"})),button("+",()=>act({blockId:b.id,action:"increment"})),button("Reset",()=>act({blockId:b.id,action:"reset"})));
    }
    if(b.type==="timer"){
      const out=document.createElement("output");out.id="timer-"+b.id;out.textContent=format(v);section.append(out);
      ["start","pause","reset"].forEach(action=>section.append(button(action,()=>act({blockId:b.id,action}))));
    }
    if(b.type==="checklist")(b.items||[]).forEach((text,i)=>section.append(button((v[i]?"[x] ":"[ ] ")+text,()=>act({blockId:b.id,action:"toggle",index:i}))));
    if(b.type==="form"){
      const form=document.createElement("form");
      const inputs={};
      for(const f of b.fields||[]){
        const label=document.createElement("label");label.textContent=f.label;
        const input=document.createElement("input");input.type=f.type==="number"?"number":"text";input.step="any";input.maxLength=500;input.value=String(v[f.key]??"");
        label.append(input);inputs[f.key]=input;form.append(label);
      }
      const submit=document.createElement("button");submit.textContent="Save";
      form.append(submit);form.onsubmit=e=>{e.preventDefault();act({blockId:b.id,action:"submit",values:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]))})};
      section.append(form);
    }
    if(b.type==="calculation"){const output=document.createElement("output");output.id="derived-"+b.id;output.textContent=String(v);section.append(output);}
    if(b.type==="navigation")section.append(button("Open "+b.label,()=>showScreen(b.target)));
    if(b.type==="aggregate"){
      if(Array.isArray(v))for(const group of v){const p=document.createElement("p");p.textContent=String(group.label)+": "+(b.aggregate==="percent"?Number(group.value).toFixed(1)+"%":String(group.value));section.append(p);}
      else {const out=document.createElement("output");out.textContent=b.aggregate==="percent"?Number(v).toFixed(1)+"%":String(v);section.append(out);}
    }
    if(b.type==="collectionList"){
      const collection=(spec.collections||[]).find(c=>c.id===b.collectionId);
      if(collection){
        const list=document.createElement("div");let previous="";
        const refresh=()=>{
          const result=queryCollection(spec,records,b);const hash=JSON.stringify(result);
          if(hash===previous)return;previous=hash;list.replaceChildren();
          const summary=document.createElement("p");summary.textContent=result.total+" matching · Page "+result.page+" of "+result.pageCount;list.append(summary);
          for(const row of result.rows){
            const line=document.createElement("p");
            const fields=b.displayFields?.length?b.displayFields:collection.fields.slice(0,3).map(f=>f.key);
            line.textContent=fields.map(key=>{const field=collection.fields.find(f=>f.key===key);return (field?.label||key)+": "+recordFieldValue(field,row[key],records)}).join(" · ");
            list.append(line,button("Edit",()=>section.append(createRecordForm(collection,row,"recordUpdate"))),button("Delete",()=>{if(confirm("Delete this record? You can undo this action."))act({action:"recordDelete",collectionId:collection.id,recordId:row.id});}));
          }
          const page=next=>act({action:"query",blockId:b.id,query:{...(records.__manifestQueries?.[b.id]||{}),page:next}});
          const prev=button("Previous",()=>page(result.page-1));prev.disabled=result.page<=1;
          const next=button("Next",()=>page(result.page+1));next.disabled=result.page>=result.pageCount;list.append(prev,next);
        };
        section.append(createQueryControls(b,collection),list);refresh();liveLists.push(refresh);
      }
    }
    if(b.type==="recordForm"){
      const collection=(spec.collections||[]).find(c=>c.id===b.collectionId);
      if(collection)section.append(createRecordForm(collection,null,"recordCreate"));
    }
    root.append(section);
  }
  paintWarnings();
  updateHud();
}
function format(n){return Math.floor(n/60).toString().padStart(2,"0")+":"+Math.floor(n%60).toString().padStart(2,"0")}
function selectControl(label,options,value,onChange){
  const wrap=document.createElement("label");wrap.textContent=label;
  const select=document.createElement("select");select.setAttribute("aria-label",label);
  for(const item of options){const option=document.createElement("option");option.value=item.value;option.textContent=item.label;select.append(option);}
  select.value=String(value??"");select.onchange=()=>onChange(select.value);wrap.append(select);return wrap;
}
function createQueryControls(block,collection){
  const form=document.createElement("form");
  const draft=structuredClone(records.__manifestQueries?.[block.id]||{});
  draft.filters=draft.filters||[];draft.pageSize=draft.pageSize||block.pageSize||10;
  draft.sort=draft.sort||block.sort;
  const fields=collection.fields.filter(f=>!block.filterFields?.length||block.filterFields.includes(f.key));
  function draw(){
    form.replaceChildren();
    const zone=document.createElement("p");zone.textContent="Dates use "+(spec.timeZone||"UTC")+". Filters combine with fixed view filters.";form.append(zone);
    if(block.searchable){const label=document.createElement("label");label.textContent="Search records";const input=document.createElement("input");input.type="search";input.value=draft.text||"";input.oninput=()=>draft.text=input.value;label.append(input);form.append(label);}
    draft.filters.forEach((filter,index)=>{
      const row=document.createElement("div"),field=fields.find(f=>f.key===filter.field)||fields[0];
      row.append(selectControl("Filter field",fields.map(f=>({value:f.key,label:f.label})),filter.field,value=>{
        const next=fields.find(f=>f.key===value);draft.filters[index]={field:value,operator:["date","datetime"].includes(next.type)?"overdue":next.type==="text"?"contains":"eq",value:next.type==="enum"?next.options[0].value:next.type==="boolean"?false:next.type==="number"?0:""};draw();
      }));
      const operators=["date","datetime"].includes(field.type)?["overdue","upcoming","today","before","after","on_or_before","on_or_after"]:field.type==="number"?["eq","ne","gt","gte","lt","lte"]:["enum","relation","boolean"].includes(field.type)?["eq","ne"]:["contains","eq","ne"];
      row.append(selectControl("Comparison",operators.map(value=>({value,label:value.replaceAll("_"," ")})),filter.operator,value=>{filter.operator=value;draw();}));
      if(filter.operator==="upcoming"){const input=document.createElement("input");input.type="number";input.min="0";input.max="3650";input.setAttribute("aria-label","Upcoming days");input.value=String(filter.days??7);input.oninput=()=>filter.days=Number(input.value);row.append(input);}
      else if(!["overdue","today"].includes(filter.operator)){
        if(field.type==="enum")row.append(selectControl("Filter value",field.options,filter.value,value=>filter.value=value));
        else if(field.type==="boolean")row.append(selectControl("Filter value",[{value:"false",label:"No"},{value:"true",label:"Yes"}],String(filter.value),value=>filter.value=value==="true"));
        else if(field.type==="relation"){
          const target=spec.collections.find(c=>c.id===field.targetCollection),label=target.fields.find(f=>f.type==="text")?.key||"id";
          row.append(selectControl("Filter value",[{value:"",label:"None"},...(records.__manifestCollections?.[target.id]||[]).map(item=>({value:item.id,label:String(item[label]||item.id)}))],filter.value,value=>filter.value=value));
        }else{const input=document.createElement("input");input.setAttribute("aria-label","Filter value");input.type=field.type==="number"?"number":field.type==="date"?"date":"text";input.value=String(filter.value??"");input.oninput=()=>filter.value=field.type==="number"?Number(input.value):input.value;row.append(input);}
      }
      row.append(button("Remove filter",()=>{draft.filters.splice(index,1);draw();}));form.append(row);
    });
    if(fields.length&&draft.filters.length<12)form.append(button("Add filter",()=>{const field=fields[0];draft.filters.push({field:field.key,operator:["date","datetime"].includes(field.type)?"overdue":field.type==="text"?"contains":"eq",value:field.type==="enum"?field.options[0].value:field.type==="boolean"?false:field.type==="number"?0:""});draw();}));
    form.append(selectControl("Sort field",[{value:"",label:block.sort?"Default order":"Insertion order"},...collection.fields.map(f=>({value:f.key,label:f.label}))],draft.sort?.field,value=>{draft.sort=value?{field:value,direction:draft.sort?.direction||"asc"}:undefined;draw();}));
    if(draft.sort)form.append(selectControl("Sort direction",[{value:"asc",label:"Ascending"},{value:"desc",label:"Descending"}],draft.sort.direction,value=>draft.sort.direction=value));
    form.append(selectControl("Page size",[...new Set([5,10,25,50,draft.pageSize])].sort((a,b)=>a-b).map(value=>({value:String(value),label:value+" per page"})),draft.pageSize,value=>draft.pageSize=Number(value)));
    const apply=document.createElement("button");apply.type="submit";apply.textContent="Apply";form.append(apply,button("Clear",()=>act({action:"query",blockId:block.id,query:{page:1}})));
  }
  form.onsubmit=event=>{event.preventDefault();act({action:"query",blockId:block.id,query:{...draft,page:1}});};draw();return form;
}
function recordFieldValue(field,value,store){
  if(field?.type==="relation"){
    const ids=field.multiple&&Array.isArray(value)?value:value?[value]:[];
    const target=(spec.collections||[]).find(c=>c.id===field.targetCollection);
    const label=target?.fields.find(f=>f.type==="text");
    const rows=store.__manifestCollections?.[field.targetCollection]||[];
    return ids.map(id=>String(label?rows.find(row=>row.id===id)?.[label.key]||id:id)).join(", ")||"—";
  }
  if(field?.type==="boolean")return value?"Yes":"No";
  if(field?.type==="enum")return field.options.find(option=>option.value===value)?.label||String(value??"—");
  return value==null||value===""?"—":String(value);
}
function createRecordForm(collection,row,action){
  const form=document.createElement("form"),controls={};
  form.style.display="grid";form.style.gap="8px";
  for(const field of collection.fields){
    const label=document.createElement("label");label.textContent=field.label;
    let input;
    if(field.type==="enum"){
      input=document.createElement("select");
      for(const item of field.options){const option=document.createElement("option");option.value=item.value;option.textContent=item.label;input.append(option);}
      input.value=row?.[field.key]??field.options[0].value;
    }else if(field.type==="relation"){
      input=document.createElement("select");input.multiple=Boolean(field.multiple);
      const target=(spec.collections||[]).find(c=>c.id===field.targetCollection);
      for(const item of records.__manifestCollections?.[field.targetCollection]||[]){
        const option=document.createElement("option");option.value=item.id;
        const title=target?.fields.find(f=>f.type==="text");option.textContent=String(title?item[title.key]||item.id:item.id);
        const current=row?.[field.key];
        option.selected=field.multiple?Array.isArray(current)&&current.includes(item.id):current===item.id;
        input.append(option);
      }
      if(!field.multiple){const empty=document.createElement("option");empty.value="";empty.textContent="None";input.prepend(empty);}
    } else {
      input=document.createElement("input");
      input.type=field.type==="boolean"?"checkbox":field.type==="number"?"number":field.type==="date"?"date":"text";
      if(field.type==="number")input.step="any";
      if(field.type==="datetime")input.placeholder="ISO date-time with offset, e.g. 2026-11-28T14:00:00-05:00";
      if(field.type==="boolean")input.checked=Boolean(row?.[field.key]);
      else input.value=String(row?.[field.key]??(field.type==="number"?"0":""));
    }
    label.append(input);form.append(label);controls[field.key]=input;
  }
  const save=document.createElement("button");save.textContent=action==="recordCreate"?"Add record":"Save changes";form.append(save);
  form.onsubmit=e=>{e.preventDefault();const values={};for(const field of collection.fields){const input=controls[field.key];values[field.key]=field.type==="boolean"?input.checked:field.type==="relation"?field.multiple?Array.from(input.selectedOptions,o=>o.value):input.value:field.type==="number"?(input.value===""?0:Number(input.value)):input.value;}act({action,collectionId:collection.id,recordId:row?.id,values});};
  return form;
}
async function updateHud(){
  let text=renderScreen(spec,records,current().id);
  const options=targets();
  const lines=text.split("\\n");lines[1]="> "+(options[focus]?.label||"Swipe to change screen");text=lines.join("\\n");
  hud.textContent=text;
  if(bridge && text!==lastText){
    lastText=text;
    try {
      const ok=await bridge.textContainerUpgrade(new TextContainerUpgrade({containerID:1,containerName:"main",content:text}));
      if(!ok)status.textContent="Display update rejected by bridge";
    } catch(e){status.textContent=e.message;}
  }
}
async function gesture(kind){
  const options=targets();
  if(kind==="double"){
    if(screenIndex===0)await bridge?.shutDownPageContainer(1);else showScreen(spec.screens[0].id);
    return;
  }
  if(kind==="up"||kind==="down"){
    if(kind==="down" && focus>=options.length-1){screenIndex=(screenIndex+1)%spec.screens.length;focus=0;paint();}
    else if(kind==="up" && focus===0){screenIndex=(screenIndex+spec.screens.length-1)%spec.screens.length;focus=0;paint();}
    else {focus=Math.max(0,Math.min(options.length-1,focus+(kind==="down"?1:-1)));updateHud();}
    return;
  }
  const target=options[focus];if(!target)return;
  const b=target.b;
  if(b.type==="navigation"){showScreen(b.target);return;}
  if(b.type==="counter")await act({blockId:b.id,action:"increment"});
  if(b.type==="timer")await act({blockId:b.id,action:records[b.id]?.startedAt?"pause":"start"});
  if(b.type==="checklist")await act({blockId:b.id,action:"toggle",index:target.index});
}
async function connect(){
  status.textContent="Waiting for Even app bridge…";
  let timeout;
  try{
    const ready=await Promise.race([waitForEvenAppBridge(),new Promise((_,reject)=>timeout=setTimeout(()=>reject(new Error("Browser preview • no Even bridge detected. Open in the official simulator or Even app.")),6000))]);
    clearTimeout(timeout);
    const saved=await ready.getLocalStorage(storageKey);
    if(saved){try{records=JSON.parse(saved)}catch{}}
    const result=await ready.createStartUpPageContainer(new CreateStartUpPageContainer({containerTotalNum:1,textObject:[new TextContainerProperty({containerID:1,containerName:"main",xPosition:0,yPosition:0,width:576,height:288,borderWidth:0,paddingLength:4,isEventCapture:1,content:renderScreen(spec,records,current().id)})]}));
    if(result!==0)throw new Error("Bridge rejected startup page: "+result);
    bridge=ready;
    unsubscribe?.();
    unsubscribe=bridge.onEvenHubEvent(event=>{
      const e=event.textEvent??event.listEvent;if(!e)return;
      const type=e.eventType;
      const kind=type===OsEventTypeList.SCROLL_TOP_EVENT?"up":type===OsEventTypeList.SCROLL_BOTTOM_EVENT?"down":type===OsEventTypeList.DOUBLE_CLICK_EVENT?"double":type===OsEventTypeList.CLICK_EVENT||type===undefined?"click":null;
      if(kind)gesture(kind).catch(err=>status.textContent=err.message);
    });
    status.textContent="Even bridge active • hardware identity not verified";
    lastText="";paint();
  }catch(e){status.textContent=e.message;}finally{clearTimeout(timeout);}
}
document.getElementById("connect").onclick=connect;
const warningHost=document.getElementById("warnings");
function paintWarnings(){
  warningHost.replaceChildren();
  for(const warning of activeWarnings(spec,records)){
    const item=document.createElement("p");item.setAttribute("role","alert");item.textContent="Warning: "+warning.message+" ";
    item.append(button("Dismiss",()=>act({action:"dismissNotice",noticeId:warning.id})));
    warningHost.append(item);
  }
}
["up","click","down","double"].forEach(kind=>document.getElementById("controls").append(button(kind,()=>gesture(kind))));
window.addEventListener("pagehide",()=>unsubscribe?.());
let ticking=false;
setInterval(async()=>{
  if(!ticking&&hasPendingTimerEffects(spec,records)){ticking=true;try{await act({action:"tick"});}finally{ticking=false;}}
  for(const b of blocks())if(b.type==="timer"){const out=document.getElementById("timer-"+b.id);if(out)out.textContent=format(getBlockValue(b,records));}
  for(const b of blocks())if(b.type==="calculation"){const out=document.getElementById("derived-"+b.id);if(out)out.textContent=String(getBlockValue(b,records,Date.now(),spec));}
  for(const refresh of liveLists)refresh();
  paintWarnings();
  updateHud();
},1000);
paint();connect();
`;
export const standaloneHtml = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Manifest app</title>
<style>
:root{font-family:system-ui,sans-serif;color:#e0efd7;background:#0b110d}body{max-width:900px;margin:40px auto;padding:0 24px}
button,input,select{font:inherit;color:inherit;background:#1b2a20;border:1px solid #40513e;border-radius:8px;padding:10px 16px;margin:4px;cursor:pointer}
button:hover{background:#2c4030}section{border:1px solid #28392b;padding:20px;margin:16px 0;border-radius:12px}h2{font-size:16px}
output{font-size:32px;margin:16px;display:inline-block}label{display:block;margin:8px}input{max-width:90%}
pre{box-sizing:border-box;width:100%;max-width:576px;min-height:288px;padding:12px;background:#001205;color:#66f68a;white-space:pre-wrap;font:20px/26px monospace;border-radius:12px}
small,#status{color:#94b09b}nav{display:flex;flex-wrap:wrap}
</style></head><body><p id="status">Browser preview · offline local records</p><div id="warnings" aria-live="polite"></div><button id="connect">Connect Even bridge</button><main id="app"></main><h2>HUD browser approximation</h2><pre id="hud"></pre><div id="controls"></div><p><small>G2/R1: swipe to focus or change screen, press to activate, double press to return home; at root, double press opens the system exit confirmation. Forms are edited on the phone/browser. Timers and rules run while the app is foregrounded only; no background notifications. Browser previews are not device verification.</small></p><script type="module" src="./main.js"></script></body></html>`;
export const standaloneBuild = `import {build} from "esbuild";
import {mkdir,copyFile} from "node:fs/promises";
await mkdir("dist",{recursive:true});
await build({entryPoints:["src/main.ts"],bundle:true,format:"esm",platform:"browser",target:"es2022",outfile:"dist/main.js",minify:true});
await copyFile("index.html","dist/index.html");
await copyFile("public/icon.png","dist/icon.png");
`;
export const standaloneServe = `import http from "node:http";
import {readFile} from "node:fs/promises";
const files={"/":"index.html","/index.html":"index.html","/main.js":"main.js","/icon.png":"icon.png"};
const types={"index.html":"text/html","main.js":"text/javascript","icon.png":"image/png"};
http.createServer(async(req,res)=>{const name=files[(req.url||"/").split("?")[0]];if(!name){res.writeHead(404);res.end();return;}try{res.setHeader("Content-Type",types[name]);res.end(await readFile(new URL("./dist/"+name,import.meta.url)));}catch{res.writeHead(500);res.end("Run npm run build first");}}).listen(Number(process.env.PORT||5173),"0.0.0.0");
`;
