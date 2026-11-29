import {
  AppSpecSchema,createHubGate,createHudController,buildHudVisual,visualFromText,
  createPresentationController,renderSemanticPresentation,calendarPresentationModel,
  presentationExpired,type Records,type HudGesture,type SemanticPresentation,
  connectedScreens,createConnectedCalendar,type ConnectedCalendarRead,
} from "@workspace/manifest-runtime";
import type {ManifestApp,HubDecision,ComposeInput,ComposeResult,RuntimeCommandPlan,RuntimeCommandExecutionResult,RuntimeInput,ValidationReport,ExportResult,ChatMessage} from "@workspace/api-client-react";

export const HUB_SPEC=AppSpecSchema.parse({schemaVersion:1,name:"Manifest Hub",description:"Private voice workshop",category:"Utilities",permissions:[],
  screens:[{id:"manifest_hub",title:"Manifest Hub",blocks:[{id:"hub_intro",type:"text",label:"Manifest",text:"Your private app workshop"}]}]});
export type HubChoice={id:string;label:string};
export type HubState={phase:string;mode:"home"|"library"|"screens"|"app"|"review"|"notice";heading:string;lines:string[];choices:HubChoice[];selected:number;active?:ManifestApp;error:string;reviewPage:number};
type Pending={label:string;pages:string[][];seenLast:boolean;run:()=>Promise<void>;cancel?:()=>Promise<unknown>};
export type HubServices={
  list:()=>Promise<ManifestApp[]>;get:(id:string)=>Promise<ManifestApp>;
  route:(command:string,activeAppId?:string,pending?:string,messages?:ChatMessage[])=>Promise<HubDecision>;
  compose:(input:ComposeInput)=>Promise<ComposeResult>;
  plan:(id:string,command:string,screenId:string)=>Promise<RuntimeCommandPlan>;
  execute:(id:string,token:string,confirmed:boolean)=>Promise<RuntimeCommandExecutionResult>;
  action:(id:string,input:RuntimeInput)=>Promise<Records>;
  validate:(id:string)=>Promise<ValidationReport>;prepare:(id:string)=>Promise<ExportResult>;
  changed:()=>void;listen:()=>void;exit:()=>Promise<unknown>;now?:()=>number;
  agenda?:(presentation:SemanticPresentation)=>Promise<SemanticPresentation>;
  calendarRead?:ConnectedCalendarRead;
};
const choice=(id:string,label:string)=>({id,label});
function pages(lines:string[]){
  const wrapped=lines.flatMap(line=>{
    let chars=Array.from(line);const a:string[]=[];
    while(chars.length>40){const space=chars.lastIndexOf(" ",40),cut=space>=20?space:40;
      a.push(chars.slice(0,cut).join(""));chars=chars.slice(cut+(space>=20?1:0));}
    if(chars.length)a.push(chars.join(""));return a.length?a:[""];
  });
  const result:string[][]=[];for(let i=0;i<wrapped.length;i+=5)result.push(wrapped.slice(i,i+5));
  return result.length?result:[["Review this request."]];
}
export function createGlassesHub(services:HubServices){
  const gate=createHubGate();
  const state:HubState={phase:"idle",mode:"home",heading:"Manifest Hub",lines:["Private app workshop","Choose Speak to describe a tool."],choices:[],selected:0,error:"",reviewPage:0};
  let library:ManifestApp[]=[],pending:Pending|undefined,thread:ChatMessage[]=[],detail:ReturnType<typeof createPresentationController>|undefined;
  let generation=0,detailOpened=0,detailTouched=0;
  const now=services.now??Date.now;
  let actionTail:Promise<unknown>=Promise.resolve();
  const connectedCalendar=createConnectedCalendar({read:services.calendarRead,changed:()=>services.changed(),now});
  const appProjection=()=>connectedScreens(AppSpecSchema.parse(state.active?.spec??HUB_SPEC),state.active?.permissions??[]);
  function syncCalendar(){
    const target=appProjection().calendarScreenId;
    if(state.mode==="app"&&state.active&&target&&appController.view().screenId===target)connectedCalendar.enter(state.active.id);
    else if(connectedCalendar.key)connectedCalendar.leave(false);
  }
  const appController=createHudController({spec:()=>appProjection().spec,records:()=>state.active?.records as Records??{},
    drafts:()=>({}),now:()=>now(),changed:()=>{syncCalendar();services.changed();},exit:services.exit,
    execute:async input=>{
      if(!state.active)throw Error("No active app.");
      const operation=services.action(state.active.id,input as RuntimeInput);actionTail=operation.catch(()=>{});
      const records=await operation;
      if(state.active)state.active={...state.active,records};services.changed();
    },
  });
  function emit(){syncCalendar();state.selected=Math.max(0,Math.min(state.selected,state.choices.length-1));services.changed();}
  function notice(title:string,lines:string[],extra:HubChoice[]=[]){
    state.mode="notice";state.heading=title;state.lines=lines;state.selected=0;
    state.choices=[...extra,choice("notice-details","Read full result"),choice("speak","Speak"),...(state.active?[choice("resume","Resume app")]:[]),choice("home","Manifest Hub")];emit();
  }
  function home(){
    detail=undefined;state.mode="home";state.heading="Manifest Hub";state.lines=["Speak to create, edit or use an app.","Saves stay private. Public submission is separate."];
    state.selected=0;state.choices=[choice("speak","Speak to Manifest"),choice("library","Your library"),...(state.active?[choice("resume","Resume "+state.active.name)]:[])];emit();
  }
  async function refreshLibrary(){
    const version=generation,result=await services.list();if(version!==generation)return;
    library=result;state.mode="library";state.heading="Your private library";
    state.lines=library.length?["Choose an app to launch."]:["No saved apps. Speak to create one."];
    state.choices=[...library.map(a=>choice("app:"+a.id,a.name)),choice("speak","Speak"),choice("home","Manifest Hub")];state.selected=0;emit();
  }
  async function launch(id:string){
    const version=generation,app=await services.get(id);if(version!==generation)return;AppSpecSchema.parse(app.spec);
    state.active=app;state.mode="app";state.heading=app.name;state.lines=[];state.error="";
    state.selected=0;state.choices=[];appController.selectScreen(AppSpecSchema.parse(app.spec).screens[0]!.id);emit();
  }
  function review(){
    if(!pending)return;
    state.mode="review";state.heading="Review · "+(state.reviewPage+1)+"/"+pending.pages.length;
    state.lines=pending.pages[state.reviewPage]??[];
    if(state.reviewPage===pending.pages.length-1)pending.seenLast=true;
    state.choices=[...(state.reviewPage<pending.pages.length-1?[choice("next-review","Next review page")]:[choice("confirm","Confirm once")]),
      ...(state.reviewPage>0?[choice("previous-review","Previous review page")]:[]),choice("cancel","Cancel"),choice("speak","Speak a reply")];
    state.selected=0;emit();
  }
  function arm(label:string,lines:string[],run:()=>Promise<void>,cancel?:()=>Promise<unknown>){
    pending={label,pages:pages(lines),seenLast:false,run,cancel};state.reviewPage=0;review();
  }
  async function cancel(){
    const old=pending;pending=undefined;detail=undefined;
    if(old?.cancel)await old.cancel();
    notice("Cancelled",["No pending action was executed."]);
  }
  async function confirm(){
    const current=pending;
    if(!current){notice("No pending review",["Describe a request first."]);return;}
    if(!current.seenLast){state.error="Read every review page before authorizing this request.";review();return;}
    pending=undefined; // consume locally before any network work; server token is independently one-use
    await current.run();
  }
  async function compose(intent:HubDecision){
    const version=generation;
    state.heading=intent.kind==="edit"?"Editing your app":"Creating your app";state.lines=["Generating and validating a constrained definition.","Saving privately; not submitting publicly."];emit();
    const res=await services.compose({prompt:intent.prompt!,...(intent.kind==="edit"?{appId:intent.appId}:{}),messages:thread.slice(-8)});
    if(version!==generation)return;
    if(res.kind==="clarification"||!res.app){
      thread=[...thread,{role:"user" as const,content:intent.prompt!},{role:"assistant" as const,content:[res.message,...res.questions??[]].join("\n")}].slice(-8);
      notice("A detail is needed",[res.message,...res.questions??[]]);return;
    }
    AppSpecSchema.parse(res.app.spec);thread=[];library=[];state.active=res.app;
    const report=await services.validate(res.app.id);
    if(version!==generation)return;
    notice(res.kind==="created"?"Saved privately":"Edit saved privately",[res.app.name,res.message,
      "Definition validation: "+(report.valid?"passed":"needs review"),"Not submitted to public Even Hub."],
      [choice("resume","Launch "+res.app.name),choice("prepare","Review package readiness")]);
  }
  let calendarResult:SemanticPresentation|undefined;
  async function operate(intent:HubDecision){
    const version=generation,app=await services.get(intent.appId!);if(version!==generation)return;AppSpecSchema.parse(app.spec);state.active=app;
    const selected=appController.view().screenId;
    const screen=app.spec.screens.some(s=>s.id===selected)?selected:app.spec.screens[0]!.id;
    const plan=await services.plan(app.id,intent.prompt!,screen);
    if(version!==generation)return;
    if(plan.status!=="ready"||!plan.planToken){notice("Please clarify",[plan.message,...(plan.question?[plan.question]:[])]);return;}
    const lines=[plan.message,...plan.steps.flatMap(s=>[
      s.label,...(s.kind==="calendarCreate"?[
        "Title: "+s.summary,"Start: "+s.startLocal,"End: "+s.endLocal,"Timezone: "+s.timeZone,"Calendar: your primary Google Calendar",
        "One external write. No invitations. App Undo cannot undo a Calendar write."]:[]),
      ...(s.action?.values?[JSON.stringify(s.action.values)]:[]),
      ...(s.action?.adjustments?[JSON.stringify(s.action.adjustments)]:[]),
    ]),...plan.confirmationReasons];
    arm(("Run: "+intent.prompt).slice(0,5500),lines,async()=>{
      const executionGeneration=generation;
      const result=await services.execute(app.id,plan.planToken!,true);
      if(executionGeneration!==generation)return;
      state.active=result.app;appController.selectScreen(result.finalScreenId);
      calendarResult=result.calendarPresentation?calendarPresentationModel(result.calendarPresentation):undefined;
      if(result.navigateToHub){home();return;}
      notice("Command completed",calendarResult?["Calendar operation completed.","Its details stay private until you choose Show Calendar result."]:result.querySummaries.length?result.querySummaries:["Validated actions completed."],
        [...(calendarResult?[choice("calendar","Show Calendar result")]:[]),choice("resume","Return to app")]);
    },()=>services.execute(app.id,plan.planToken!,false));
  }
  async function prepare(){
    const version=generation;
    if(!state.active){notice("Select an app",["Choose an app from your library first."]);return;}
    const report=await services.validate(state.active.id);
    if(version!==generation)return;
    notice("Private package review",[state.active.name,report.valid?"Validation passed.":"Validation needs attention.",
      "Preparation makes private downloads, not an Even Hub submission.","Official upload, review and approval require your separate action."],
      report.valid?[choice("build-package","Prepare private package")]:[]);
  }
  async function handle(intent:HubDecision){
    if(intent.kind==="confirm"){await confirm();return;}
    if(intent.kind==="cancel"){await cancel();return;}
    if(pending){const old=pending;pending=undefined;await old.cancel?.();}
    detail=undefined;
    switch(intent.kind){
      case"hub":home();break;
      case"launch":await launch(intent.appId!);break;
      case"clarification":notice("Please clarify",[intent.message]);break;
      case"operate":await operate(intent);break;
      case"prepare":if(intent.appId)state.active=await services.get(intent.appId);await prepare();break;
      case"create":case"edit":
        arm(intent.kind==="create"?"Create private app":"Edit "+intent.appId,
          [intent.kind==="create"?"Create and save a private app.":"Edit the saved definition; preserve existing records.",intent.prompt!,
            "Review the result before launching. Nothing is publicly submitted."],()=>compose(intent));break;
    }
  }
  async function work(task:()=>Promise<void>){
    return gate.run(async current=>{
      state.phase="working";state.error="";emit();
      try{await appController.settled();await actionTail;if(current())await task();}catch(error){
        if(!current())return;
        state.error=error instanceof Error?error.message:"Request failed.";
        const status=(error as {status?:number})?.status;
        if(status===401||status===403)notice("Companion setup required",["No new permissions were granted.","Finish sign-in, OAuth or app tool grants on your companion.","Use Account & OAuth setup or the active Studio link, then return."],[choice("home","Manifest Hub")]);
        else notice("Request needs attention",["A request may have completed if the connection was lost.","Refresh your library before repeating a create or edit."],
          [choice("library","Refresh library")]);
      }finally{state.phase="idle";emit();}
    });
  }
  async function choose(id:string){
    if(state.phase==="recording"||state.phase==="requesting"||state.phase==="transcribing")return;
    if(id==="speak"){services.listen();return;}
    if(gate.busy())return;
    if(id==="next-review"){state.reviewPage++;review();return;}
    if(id==="previous-review"){state.reviewPage--;review();return;}
    if(id==="home"&&pending){await work(async()=>{await cancel();home();});return;}
    await work(async()=>{
      if(id==="screens"||id.startsWith("screen:"))detail=undefined;
      if(id.startsWith("app:"))await launch(id.slice(4));
      else if(id==="notice-details")detail=createPresentationController({kind:"list",title:state.heading,items:[{
        id:"notice",title:state.heading,fields:state.lines.map((line,i)=>({label:String(i+1),value:line})),
      }]});
      else if(id.startsWith("screen:")){state.mode="app";appController.selectScreen(id.slice(7));}
      else if(id==="home")home();
      else if(id==="library")await refreshLibrary();
      else if(id==="resume"&&state.active){state.mode="app";state.heading=state.active.name;state.choices=[];}
      else if(id==="confirm")await confirm();
      else if(id==="cancel")await cancel();
      else if(id==="prepare")await prepare();
      else if(id==="build-package"&&state.active){
        const result=await services.prepare(state.active.id);
        notice(result.packaged&&result.packageUrl?"Private source and package ready":"Private source prepared",[
          "Downloads are on this app's companion Publish page.",
          "Not submitted to Even Hub. Official upload, review and approval remain your separate actions.",
          result.releaseStages?.packageReady?"The package service reports package preparation complete.":"Check the release report before using a package.",
        ]);
      }else if(id==="calendar"&&calendarResult){detail=createPresentationController(calendarResult);detailOpened=detailTouched=now();}
      else if(id==="screens"&&state.active){
        state.mode="screens";state.heading="App screens";state.lines=[];
        state.choices=appProjection().spec.screens.map(s=>choice("screen:"+s.id,s.title));state.choices.push(choice("resume","Back to app"));state.selected=0;
      }
    });
  }
  home();
  return{
    state,choose,controller:appController,
    busy:gate.busy,
    setPhase(phase:string){state.phase=phase;emit();},
    fail(message:string){if(state.error===message&&state.phase==="idle")return;state.error=message;state.phase="idle";emit();},
    async submit(command:string){
      if(!command.trim()||gate.busy())return;
      calendarResult=undefined;
      const version=generation;
      await work(async()=>{
        const decision=await services.route(command,state.active?.id,pending?.label,thread);
        if(version!==generation)return;
        if(decision.kind==="clarification")thread=[...thread,{role:"user" as const,content:command},{role:"assistant" as const,content:decision.message}].slice(-8);
        await handle(decision);
      });
    },
    gesture(gesture:HudGesture){
      if(gesture==="double"){connectedCalendar.leave(false);detail=undefined;const old=pending;pending=undefined;void old?.cancel?.().catch(()=>{});
        if(state.mode==="app")void appController.gesture("double");else void services.exit();return;}
      if(gate.busy()||state.phase!=="idle")return;
      const calendarEffect=connectedCalendar.gesture(gesture);
      if(calendarEffect){
        if(calendarEffect==="close")appController.selectScreen(appProjection().spec.screens[0]!.id);
        emit();return;
      }
      if(detail){
        detailTouched=now();
        const effect=detail.gesture(gesture);
        if(effect==="close")detail=undefined;
        if(effect==="viewAgenda"||effect==="loadMore"){
          const old=detail!.view().presentation;
          const version=generation,currentDetail=detail;
          if(services.agenda)void work(async()=>{const next=await services.agenda!(old);if(version===generation&&detail===currentDetail)detail?.replace(next);});
          else state.error="Calendar agenda retrieval requires the authenticated companion.";
        }
        emit();return;
      }
      if(state.mode==="app"){void appController.gesture(gesture).catch(e=>{state.error=String(e);emit();});return;}
      if(gesture==="up"||gesture==="down"){const n=state.choices.length;state.selected=n?(state.selected+(gesture==="down"?1:-1)+n)%n:0;emit();}
      else if(gesture==="click"&&state.choices[state.selected])void choose(state.choices[state.selected]!.id);
    },
    frame(){
      if(detail?.view().presentation.source==="Google Calendar"&&presentationExpired(detailOpened,detailTouched,now()))detail=undefined;
      if(detail){const v=detail.view();return{text:v.text,svg:renderSemanticPresentation(v).svg,label:v.actionLabel};}
      if(["requesting","recording","transcribing"].includes(state.phase)){
        const text=["MANIFEST VOICE",state.phase==="recording"?"LISTENING · microphone on":state.phase==="requesting"?"Requesting microphone":"Stopping mic / transcribing",
          state.phase==="recording"?"Click: stop and transcribe":"Please wait; no app action is dispatched.",
          "20-second recording safety limit.","Menu: Hub cancels capture.","No wake word. No always-on recording."].join("\n");
        return{text,svg:visualFromText(text).svg,label:state.phase==="recording"?"Stop and transcribe":state.phase};
      }
      if(state.mode==="app"&&state.active&&state.phase==="idle"){
        const calendarView=connectedCalendar.view();
        if(calendarView)return{text:calendarView.text,svg:renderSemanticPresentation(calendarView).svg,label:calendarView.actionLabel};
        const view=appController.view(),spec=appProjection().spec;
        return{text:view.text,svg:buildHudVisual(spec,state.active.records as Records,view.screenId,{focusLabel:view.focusLabel}).svg,label:view.focusLabel};
      }
      const windowStart=Math.max(0,state.selected-1);
      const text=[state.phase==="recording"?"LISTENING · microphone on":state.phase==="working"?"WORKING · "+state.heading:state.heading,...state.lines.slice(0,5),
        ...state.choices.slice(windowStart,windowStart+2).map((c,i)=>(i+windowStart===state.selected?"> ":"  ")+c.label),
        state.choices.length?`${state.selected+1}/${state.choices.length} · Up/down · Click`:"",state.error].filter(Boolean).join("\n");
      return{text,svg:visualFromText(text).svg,label:state.choices[state.selected]?.label??state.phase};
    },
    clear(){generation++;connectedCalendar.leave(false);gate.invalidate();const old=pending;pending=undefined;void old?.cancel?.().catch(()=>{});detail=undefined;calendarResult=undefined;thread=[];state.error="";home();},
  };
}
