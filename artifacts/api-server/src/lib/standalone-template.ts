// Trusted source template. AI output is written to definition.json, never interpolated into executable source.
export const standaloneMain = `
import {AppSpecSchema,applyAction,getBlockValue,isVisible,renderScreen,initializeRecords,activeWarnings,canUndo,queryCollection,hasPendingTimerEffects,createHudController,createScreenMenu,openCaptureSession,createHudTrace,observeEvenTransport,safeTraceError,timerButtonLabel,validateRuntimeCommandPlan,executeRuntimeCommand,hasEvenHost,createPresentationController,renderSemanticPresentation,presentationForScreen,decodeEvenGesture,connectedScreens,createConnectedCalendar} from "./runtime";
import definition from "../definition.json";
import connectedCapabilities from "../connected-capabilities.json";
import manifest from "../app.json";
import {waitForEvenAppBridge,TextContainerProperty,TextContainerUpgrade,CreateStartUpPageContainer,RebuildPageContainer,MenuContainerProperty,MenuItemProperty} from "@evenrealities/even_hub_sdk";
import {ImageContainerProperty,ImageRawDataUpdate,ImageRawDataUpdateResult} from "@evenrealities/even_hub_sdk";
import {createHudPainter,queueHudBridge} from "./hud-raster";
const projection=connectedScreens(AppSpecSchema.parse(definition),connectedCapabilities.calendarRead?["calendar.read"]:[]);
const spec=projection.spec;
const storageKey="manifest:"+manifest.package_id;
let records={};
let localRecordsLoaded=false;
let bridge=null,pageSession=null,connectionAttempt=0,connectionAbort=null;
const drafts={};
try { const saved=localStorage.getItem(storageKey);if(saved){records=JSON.parse(saved);localRecordsLoaded=true;} } catch {}
records=initializeRecords(spec,records);
const root=document.getElementById("app");
const status=document.getElementById("status");
const hud=document.getElementById("hud");
let lastText="";
let liveLists=[];
let displayUpdates=Promise.resolve();
let actionQueue=Promise.resolve();
const trace=createHudTrace();
let transportObserver=null;
const traceDetails=document.createElement("details");
const traceSummary=document.createElement("summary");traceSummary.textContent="Safe input trace — metadata and numeric state only";
const traceOutput=document.createElement("textarea");traceOutput.readOnly=true;traceOutput.rows=12;traceOutput.id="hud-trace-output";
traceOutput.style.width="100%";traceOutput.setAttribute("aria-label","Safe input trace");
traceDetails.append(traceSummary,traceOutput,button("Clear trace",()=>trace.clear()),button("Check listener",()=>{
  trace.add("subscription.check",{sdkSubscription:Boolean(pageSession),rawHookCurrent:transportObserver?.current()??false,bridgeMatches:window.EvenAppBridge===bridge});
}));
document.body.append(traceDetails);trace.subscribe(()=>traceOutput.value=trace.json());
// Standalone has no inherited OAuth session. Shared read UI fails explicitly
// until an owner configures an authenticated service; never embed owner tokens.
const connectedCalendar=createConnectedCalendar({changed:()=>paint()});
function syncCalendar(){
  if(controller.view().screenId===projection.calendarScreenId)connectedCalendar.enter(manifest.package_id);
  else if(connectedCalendar.key)connectedCalendar.leave(false);
}
const controller=createHudController({spec:()=>spec,records:()=>records,drafts:()=>drafts,
  clearDraft:id=>delete drafts[id],execute:input=>act(input,true),changed:()=>paint(),exit:()=>pageSession?.exit()??"preview",trace:trace.add});
const screenMenu=createScreenMenu(spec);
let presentation=null,presentationOpened=0,presentationTouched=0;
function closePresentation(){presentation=null;lastText="";void updateHud();}
function displayFrame(){
  const frame=controller.view();
  const calendarView=connectedCalendar.view();
  if(calendarView)return {...frame,text:calendarView.text,visual:renderSemanticPresentation(calendarView)};
  if(!presentation)return frame;
  const view=presentation.view();
  return {...frame,text:view.text,visual:renderSemanticPresentation(view)};
}
const gesture=kind=>{
  const calendarEffect=connectedCalendar.gesture(kind);
  if(calendarEffect==="handled")return Promise.resolve();
  if(calendarEffect==="close"){controller.selectScreen(spec.screens[0].id);return Promise.resolve();}
  if(presentation){
    presentationTouched=Date.now();
    const effect=presentation.gesture(kind);
    if(effect==="hostDouble"){presentation=null;}
    else{
      if(effect==="close")presentation=null;
      if(effect==="viewAgenda"||effect==="loadMore")status.textContent="Live personal Calendar requires the signed-in hosted companion. No event was created.";
      lastText="";void updateHud();return Promise.resolve();
    }
  }
  return controller.gesture(kind);
};
document.body.append(button("Explore this screen's data",()=>{
  const model=presentationForScreen(spec,records,current().id);
  if(!model){status.textContent="No structured data is available on this screen.";return;}
  presentation=createPresentationController(model);presentationOpened=presentationTouched=Date.now();lastText="";void updateHud();
}),button("Close data view",closePresentation));
setInterval(()=>{if(presentation&&(Date.now()-presentationTouched>=60000||Date.now()-presentationOpened>=300000))closePresentation();},1000);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")closePresentation();});
// Optional voice service: loopback companion only, disabled until owner configures it.
const voice=document.createElement("section");
const voiceTitle=document.createElement("h2");voiceTitle.textContent="Operate this app by typing or recording";
const command=document.createElement("textarea");command.maxLength=2000;command.setAttribute("aria-label","Runtime command");
const consent=document.createElement("input");consent.type="checkbox";
const consentLabel=document.createElement("label");consentLabel.append(consent,document.createTextNode("I consent to sending this recording for transcription and relevant app data for command planning."));
const voiceStatus=document.createElement("p");voiceStatus.setAttribute("role","status");
let reviewed=null,voiceBusy=false,mic=null,media=null,micCancelled=false;
function cancelVoiceRecording(){micCancelled=true;if(mic?.state==="recording")mic.stop();media?.getTracks().forEach(t=>t.stop());}
window.addEventListener("pagehide",cancelVoiceRecording);
document.addEventListener("visibilitychange",()=>{if(document.hidden)cancelVoiceRecording();});
function voiceFingerprint(){return JSON.stringify(records);}
async function voiceFetch(path,data){
  if(!/^https?:$/.test(location.protocol)||!["localhost","127.0.0.1"].includes(location.hostname))
    throw new Error("Optional voice requires the separately configured local companion service. Packaged offline mode keeps manual controls.");
  const response=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),credentials:"same-origin"});
  const output=await response.json();if(!response.ok)throw new Error(output.error||"Voice service unavailable.");return output;
}
const reviewButton=button("Review command",async()=>{
  if(voiceBusy)return;if(!consent.checked)throw new Error("Consent is required before sending app context.");
  voiceBusy=true;reviewed=null;
  const fingerprint=voiceFingerprint(),screenId=current().id;
  try{
    const plan=await voiceFetch("/voice/plan",{command:command.value,spec,records,activeScreenId:screenId});
    const validated=validateRuntimeCommandPlan(spec,records,screenId,plan,"standalone");
    voiceStatus.textContent=validated.plan.message+(validated.plan.question?" "+validated.plan.question:"")+" "+validated.plan.steps.map(s=>s.label).join("; ");
    if(plan.status==="ready"){reviewed={plan:validated.plan,screenId,fingerprint,id:crypto.randomUUID()};voiceStatus.textContent+=" Review all steps, then Confirm and run.";}
  }finally{voiceBusy=false;}
});
const confirmButton=button("Confirm and run",()=>{
  if(!reviewed)throw new Error("Review a command first.");
  const selected=reviewed;
  const job=actionQueue.then(async()=>{
    if(selected.fingerprint!==voiceFingerprint())throw new Error("Data changed. Review a new plan.");
    const result=executeRuntimeCommand(spec,records,selected.screenId,selected.plan,selected.id,true,"standalone");
    const previous=records;records=result.records;
    try{await persist();}catch(e){records=previous;throw e;}
    reviewed=null;showScreen(result.finalScreenId);paint();voiceStatus.textContent=result.querySummaries.length?result.querySummaries.join("\\n\\n"):"Command completed.";
  });
  actionQueue=job.catch(()=>{});return job;
});
const recordButton=button("Record on this device",async()=>{
  if(!consent.checked)throw new Error("Recording consent required.");
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined")throw new Error("Microphone unavailable; type instead.");
  if(mic||voiceBusy)return;
  micCancelled=false;
  media=await navigator.mediaDevices.getUserMedia({audio:true});
  const type=["audio/webm;codecs=opus","audio/webm","audio/ogg;codecs=opus","audio/mp4"].find(t=>MediaRecorder.isTypeSupported(t));
  const recorder=new MediaRecorder(media,type?{mimeType:type}:undefined);mic=recorder;
  let chunks=[],size=0;
  const timer=setTimeout(()=>{if(recorder.state==="recording")recorder.stop();},120000);
  recorder.ondataavailable=e=>{size+=e.data.size;if(size<=10*1024*1024)chunks.push(e.data);else recorder.stop();};
  recorder.onstop=async()=>{
    clearTimeout(timer);media?.getTracks().forEach(t=>t.stop());media=null;mic=null;
    if(micCancelled){chunks=[];voiceStatus.textContent="Local recording discarded.";return;}
    try{
      if(size>10*1024*1024)throw new Error("Recording exceeded 10 MiB.");
      const blob=new Blob(chunks,{type:recorder.mimeType});chunks=[];voiceBusy=true;
      const bytes=new Uint8Array(await blob.arrayBuffer());let binary="";
      for(const byte of bytes)binary+=String.fromCharCode(byte);
      const result=await voiceFetch("/voice/transcribe",{source:"browser",consent:"transcription-v1",audio:btoa(binary)});
      command.value=(command.value+" "+result.text).trim();voiceStatus.textContent="Transcript ready. Review and submit separately.";
    }catch(e){voiceStatus.textContent=e.message;}finally{voiceBusy=false;}
  };
  recorder.onerror=()=>{cancelVoiceRecording();voiceStatus.textContent="Microphone failed. Type instead.";};
  recorder.start(250);voiceStatus.textContent="Recording. Stop to transcribe; microphone is not always on.";
});
voice.append(voiceTitle,command,consentLabel,reviewButton,confirmButton,button("Cancel plan",()=>{reviewed=null;voiceStatus.textContent="Plan cancelled.";}),recordButton,
  button("Stop and transcribe",()=>{if(mic?.state==="recording")mic.stop();}),button("Cancel recording",cancelVoiceRecording),voiceStatus);
document.body.append(voice);
function current(){return spec.screens.find(s=>s.id===controller.view().screenId)||spec.screens[0]}
function blocks(){return current().blocks.filter(b=>isVisible(b,records))}
async function persist(){
  localStorage.setItem(storageKey,JSON.stringify(records));
  localRecordsLoaded=true;
  trace.add("persistence.response",{mode:"local",result:"saved"});
  if(bridge)try{
    const result=await queueHudBridge(bridge,()=>bridge.setLocalStorage(storageKey,JSON.stringify(records)));
    trace.add("persistence.native",{result});
    if(result!==true)throw new Error("Even storage rejected");
  }
  catch{trace.add("persistence.native",{result:"rejected"});status.textContent="Saved in this browser; Even storage sync failed. Keep this browser data.";}
}
function act(input,strict=false){
  const execute=async()=>{
  const previous=records;
  try{
    records=applyAction(spec,records,{actionId:crypto.randomUUID(),...input});await persist();
    if(input.action==="submit")delete drafts[input.blockId];
    if(input.action==="recordCreate")for(const b of spec.screens.flatMap(s=>s.blocks))if(b.type==="recordForm"&&b.collectionId===input.collectionId)delete drafts[b.id];
    paint();
  }
  catch(e){records=previous;status.textContent=e.message;paint();if(strict)throw e;}
  };
  const result=actionQueue.then(execute,execute);
  actionQueue=result.catch(()=>{});
  return result;
}
function button(text,fn){
  const b=document.createElement("button");b.type="button";b.textContent=text;b.onclick=()=>Promise.resolve(fn()).catch(e=>{status.textContent=e.message});return b;
}
function showScreen(id){presentation=null;controller.selectScreen(id)}
function paint(){
  syncCalendar();
  root.replaceChildren();
  liveLists=[];
  document.title=spec.name;
  const h=document.createElement("h1");h.textContent=spec.name;root.append(h);
  if(canUndo(records))root.append(button("Undo last action",()=>act({action:"undo"})));
  const nav=document.createElement("nav");
  spec.screens.forEach(s=>nav.append(button((s.id===current().id?"• ":"")+s.title,()=>showScreen(s.id))));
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
      const running=records[b.id]?.startedAt!=null&&v>0;
      const toggle=button(timerButtonLabel(v,b.duration,running,records[b.id]?.hasStarted),()=>act({blockId:b.id,action:records[b.id]?.startedAt!=null?"pause":"start"}));
      toggle.id="timer-toggle-"+b.id;
      toggle.disabled=v<=0;section.append(toggle,button("Reset",()=>{
        if(confirm("Reset this timer to its configured duration and stop it? Other records are unchanged. Undo is available."))return act({blockId:b.id,action:"reset"});
      }));
    }
    if(b.type==="checklist")(b.items||[]).forEach((text,i)=>section.append(button((v[i]?"[x] ":"[ ] ")+text,()=>act({blockId:b.id,action:"toggle",index:i}))));
    if(b.type==="form"){
      const form=document.createElement("form");
      const inputs={};
      for(const f of b.fields||[]){
        const label=document.createElement("label");label.textContent=f.label;
        const input=document.createElement("input");input.type=f.type==="number"?"number":"text";input.step="any";input.maxLength=500;input.value=String(drafts[b.id]?.[f.key]??v[f.key]??"");
        label.append(input);inputs[f.key]=input;form.append(label);
      }
      const submit=document.createElement("button");submit.textContent="Save";
      form.oninput=()=>{drafts[b.id]=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]));updateHud();};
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
      if(collection)section.append(createRecordForm(collection,null,"recordCreate",b.id));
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
    const zone=document.createElement("p");zone.textContent="Dates use "+(spec.timeZone||"UTC")+". "+(draft.replaceFilters?"Temporary filters replace saved view filters; the definition is unchanged.":"Filters combine with saved view filters.");form.append(zone);
    const override=document.createElement("input");override.type="checkbox";override.checked=Boolean(draft.replaceFilters);
    override.onchange=()=>{draft.replaceFilters=override.checked;};
    const overrideLabel=document.createElement("label");overrideLabel.append(override,document.createTextNode("Use temporary filters instead of saved view filters"));form.append(overrideLabel);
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
        if(filter.valueField)row.append(selectControl("Compare with field",collection.fields.filter(f=>f.type==="number").map(f=>({value:f.key,label:"Field: "+f.label})),filter.valueField,value=>filter.valueField=value));
        else if(field.type==="enum")row.append(selectControl("Filter value",field.options,filter.value,value=>filter.value=value));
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
function createRecordForm(collection,row,action,blockId){
  if(!row&&blockId)row=drafts[blockId];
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
  if(blockId){
    const capture=()=>{
      drafts[blockId]=Object.fromEntries(collection.fields.map(field=>{
        const input=controls[field.key];
        return [field.key,field.type==="boolean"?input.checked:field.type==="relation"&&field.multiple?Array.from(input.selectedOptions,o=>o.value):input.value];
      }));updateHud();
    };
    form.addEventListener("input",capture);form.addEventListener("change",capture);
  }
  return form;
}
async function updateHud(){
  const frame=displayFrame(),text=frame.text,frameKey=frame.visual.key;
  hud.innerHTML=frame.visual.svg;
  hud.setAttribute("role","img");hud.setAttribute("aria-label",frame.visual.description);
  hud.style.whiteSpace="normal";hud.style.padding="0";hud.style.lineHeight="0";
  const svg=hud.querySelector("svg");if(svg)svg.style.cssText="width:100%;height:auto;display:block";
  if(pageSession && frameKey!==lastText){
    const session=pageSession;
    displayUpdates=displayUpdates.catch(()=>{}).then(async()=>{
      if(pageSession!==session||frameKey===lastText||displayFrame().visual.key!==frameKey)return;
      trace.add("hud.request",{containerID:2,characters:text.length,result:"pending"});
      await session.update(text,frame.visual.svg);
      trace.add("hud.result",{containerID:2,result:true});
      lastText=frameKey;
    });
    try{await displayUpdates;}catch(e){trace.add("hud.error",safeTraceError(e));if(pageSession===session)status.textContent=e.message;}
  }
}
async function connect(){
  if(!hasEvenHost(window)){status.textContent="Browser preview: glasses connection requires the official Even app or simulator. Typing, this device's microphone and manual controls remain available.";return;}
  const attempt=++connectionAttempt;
  connectionAbort?.abort();connectionAbort=new AbortController();
  const signal=connectionAbort.signal;
  pageSession?.disconnect();pageSession=null;
  status.textContent="Waiting for Even app bridge…";
  const diagnostic=document.getElementById("capture-diagnostic")||document.body.appendChild(Object.assign(document.createElement("p"),{id:"capture-diagnostic"}));
  diagnostic.setAttribute("role","status");
  let timeout;
  try{
    const ready=await Promise.race([waitForEvenAppBridge(),new Promise((_,reject)=>timeout=setTimeout(()=>reject(new Error("Browser preview • no Even bridge detected. Open in the official simulator or Even app.")),6000))]);
    clearTimeout(timeout);
    const saved=await queueHudBridge(ready,()=>ready.getLocalStorage(storageKey));
    if(attempt!==connectionAttempt||signal.aborted)return;
    if(saved&&!localRecordsLoaded){try{records=initializeRecords(spec,JSON.parse(saved))}catch{}}
    let session;
    const paintImages=createHudPainter(async tile=>{
      const result=await queueHudBridge(ready,()=>ready.updateImageRawData(new ImageRawDataUpdate(tile)));
      const accepted=ImageRawDataUpdateResult.isSuccess(result);
      trace.add("hud.image",{containerID:tile.containerID,bytes:tile.imageData.length,result:String(result)});
      return accepted;
    });
    session=await openCaptureSession({
      key:ready,signal,content:controller.view().text,graphics:typeof ready.updateImageRawData==="function",
      svg:controller.view().visual.svg,menuObject:screenMenu.menuObject,
      host:{
        create:page=>queueHudBridge(ready,()=>ready.createStartUpPageContainer(new CreateStartUpPageContainer({...page,textObject:page.textObject.map(t=>new TextContainerProperty(t)),imageObject:page.imageObject?.map(i=>new ImageContainerProperty(i)),menuObject:page.menuObject?new MenuContainerProperty({menuItems:page.menuObject.menuItems.map(item=>new MenuItemProperty(item))}):undefined}))),
        rebuild:page=>queueHudBridge(ready,()=>ready.rebuildPageContainer(new RebuildPageContainer({...page,textObject:page.textObject.map(t=>new TextContainerProperty(t)),imageObject:page.imageObject?.map(i=>new ImageContainerProperty(i)),menuObject:page.menuObject?new MenuContainerProperty({menuItems:page.menuObject.menuItems.map(item=>new MenuItemProperty(item))}):undefined}))),
        upgrade:update=>queueHudBridge(ready,()=>ready.textContainerUpgrade(new TextContainerUpgrade(update))),
        paint:paintImages,
        subscribe:listener=>{
          const observer=observeEvenTransport(window,trace.add);transportObserver=observer;
          const off=ready.onEvenHubEvent(listener);trace.add("subscription.sdk",{result:"attached"});
          return()=>{off();observer.stop();if(transportObserver===observer)transportObserver=null;trace.add("subscription.sdk",{result:"detached"});};
        },exit:()=>queueHudBridge(ready,()=>ready.shutDownPageContainer(1)),
      },
      onEvent:event=>{
        if(event?.menuItemClickEvent)presentation=null;
        const input=decodeEvenGesture(event);
        (input?gesture(input):controller.event(event)).catch(err=>status.textContent=err.message);
      },
      onDiagnostic:d=>{
        if(attempt!==connectionAttempt)return;
        if(d.phase==="disconnected"){
          presentation=null;
          if(pageSession===session)pageSession=null;
          controller.suspend();
          status.textContent="Native session ended. Reconnect; reopen the app if the host closed it. Saved data is retained.";
        }
        diagnostic.textContent="Input capture: "+d.phase+" | input #"+d.captureId+" flag 1 | display #"+d.displayId+
          " | display "+d.renderMode+(d.graphicsResult===false?" (graphics unavailable; text fallback)":"")+
          " | registration "+d.registrationMethod+" result "+String(d.registrationResult)+" #"+d.registration+
          " | last SDK "+d.operation+" result "+String(d.result)+" | received "+d.events+" | "+d.lastEvent+
          ". Host acceptance alone does not verify native capture; a received event verifies delivery.";
      },
    });
    if(attempt!==connectionAttempt||signal.aborted){session.disconnect();return;}
    bridge=ready;pageSession=session;controller.resume();
    status.textContent="Even bridge active • hardware identity not verified";
    lastText="";paint();
  }catch(e){if(attempt===connectionAttempt)status.textContent=e.message;}finally{clearTimeout(timeout);}
}
document.getElementById("connect").onclick=()=>{
  if(controller.view().busy){status.textContent="Wait for accepted actions/system exit to finish before reconnecting.";return;}
  return connect();
};
const registerButton=button("Re-register input",async()=>{
  try{if(!pageSession)throw new Error("Connect to the official host first.");await pageSession.register();}
  catch(e){status.textContent=e.message;}
});
registerButton.id="register-input";document.getElementById("controls").append(registerButton);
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
window.addEventListener("pagehide",()=>{connectionAttempt++;connectionAbort?.abort();pageSession?.disconnect();});
let ticking=false;
setInterval(async()=>{
  if(!ticking&&hasPendingTimerEffects(spec,records)){ticking=true;try{await act({action:"tick"});}finally{ticking=false;}}
  for(const b of blocks())if(b.type==="timer"){
    const value=getBlockValue(b,records);const out=document.getElementById("timer-"+b.id);if(out)out.textContent=format(value);
    const toggle=document.getElementById("timer-toggle-"+b.id);if(toggle){toggle.textContent=timerButtonLabel(value,b.duration,records[b.id]?.startedAt!=null&&value>0,records[b.id]?.hasStarted);toggle.disabled=value<=0;}
  }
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
await build({entryPoints:["src/voice-service.ts"],bundle:true,format:"esm",platform:"node",packages:"external",outfile:"voice-service.mjs"});
`;
export const standaloneServe = `import http from "node:http";
import {readFile} from "node:fs/promises";
import {voiceRequest} from "./voice-service.mjs";
const files={"/":"index.html","/index.html":"index.html","/main.js":"main.js","/icon.png":"icon.png"};
const types={"index.html":"text/html","main.js":"text/javascript","icon.png":"image/png"};
http.createServer(async(req,res)=>{
if(req.method==="POST"&&["/voice/plan","/voice/transcribe"].includes(req.url))return voiceRequest(req,res);
const name=files[(req.url||"/").split("?")[0]];if(!name){res.writeHead(404);res.end();return;}try{res.setHeader("Content-Type",types[name]);res.end(await readFile(new URL("./dist/"+name,import.meta.url)));}catch{res.writeHead(500);res.end("Run npm run build first");}}).listen(Number(process.env.PORT||5173),"127.0.0.1");
`;
