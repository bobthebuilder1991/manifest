import {Fragment,useEffect,useRef,useState} from "react";
import {Link} from "wouter";
import {listApps,getApp,composeApp,planHubCommand,planHostedRuntimeCommand,executeHostedRuntimeCommand,runAppAction,validateApp,exportApp,getAppCalendar,manifestRequest} from "@workspace/api-client-react";
import {calendarPresentationModel,normalizePresentation} from "@workspace/manifest-runtime";
import {AppShell} from "@/components/manifest/app-shell";
import {GlassesHubPanel} from "@/components/manifest/glasses-hub-panel";
import {createGlassesHub,HUB_SPEC} from "@/lib/glasses-hub-controller";
import {createEvenAudioCapture} from "@/lib/even-audio-capture";
import {CONSENT_VERSION} from "@/lib/dictation-audio";
import {apiUrl,errMsg} from "@/lib/api";
import {microphoneOptions} from "@/lib/microphone-options";
import type {connectEven} from "@/lib/even-bridge";

type Session=Awaited<ReturnType<typeof connectEven>>;
const menu={menuItems:[{itemID:50001,itemName:"Speak to Manifest"},{itemID:50002,itemName:"Stop listening"},
  {itemID:50003,itemName:"Manifest Hub"},{itemID:50004,itemName:"App screens"},{itemID:50005,itemName:"Your library"},{itemID:50006,itemName:"Cancel review"}]};
export default function GlassesHub({native}:{native?:{microphoneConsent:boolean;onEnd:()=>void}}={}){
  const [,redraw]=useState(0),[consent,setConsent]=useState(native?.microphoneConsent??false),[text,setText]=useState(""),[connected,setConnected]=useState(false);
  const mounted=useRef(true),session=useRef<Session|null>(null),connecting=useRef(false),connectAbort=useRef<AbortController|null>(null);
  const audio=useRef<ReturnType<typeof createEvenAudioCapture>|null>(null),stopTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const upload=useRef<AbortController|null>(null),consentRef=useRef(consent);consentRef.current=consent;
  const recordingVersion=useRef(0);
  const core=useRef<ReturnType<typeof createGlassesHub>|null>(null);
  if(!core.current)core.current=createGlassesHub({
    list:listApps,get:getApp,compose:composeApp,
    route:(command,activeAppId,pending,messages)=>planHubCommand({command,activeAppId,pending,messages}),
    plan:(id,command,activeScreenId)=>planHostedRuntimeCommand(id,{command,activeScreenId,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone}),
    execute:(id,planToken,confirmed)=>executeHostedRuntimeCommand(id,{planToken,confirmed,...(!confirmed?{cancelled:true}:{})}),
    action:async(id,input)=>(await runAppAction(id,input)).records,
    validate:validateApp,prepare:exportApp,
    calendarRead:(id,range,signal)=>getAppCalendar(id,range,{signal}),
    changed:()=>{if(mounted.current&&core.current)redraw(n=>n+1);},listen:()=>{void start();},
    exit:async()=>{await cancelAudio();return session.current?.exit();},
    agenda:async model=>{
      const active=core.current?.state.active;if(!active)throw Error("Open a hosted app first.");
      const first=model.events?.[0],start=Date.parse(first?.start??"");
      const range=model.range??(Number.isFinite(start)?{timeMin:new Date(start-86400000).toISOString(),timeMax:new Date(start+7*86400000).toISOString()}:undefined);
      if(!range)throw Error("Request an agenda for a specific date.");
      const data=await getAppCalendar(active.id,{...range,...(model.kind==="agenda"&&model.nextPageToken?{pageToken:model.nextPageToken}:{})});
      const next=calendarPresentationModel({kind:"agenda",events:data.events,timeZone:model.timeZone??Intl.DateTimeFormat().resolvedOptions().timeZone,...range,nextPageToken:data.nextPageToken});
      if(model.kind==="agenda"&&model.nextPageToken)next.events=[...model.events??[],...next.events??[]];
      next.selectedId=data.events[0]?.id;return normalizePresentation(next);
    },
  });
  const hub=core.current,state=hub.state,frame=hub.frame();
  async function cancelAudio(){
    recordingVersion.current++;clearTimeout(stopTimer.current);upload.current?.abort();upload.current=null;
    const capture=audio.current;audio.current=null;
    if(capture)await capture.cancel();
    if(mounted.current)hub.setPhase("idle");
  }
  async function disconnect(){
    connectAbort.current?.abort();connectAbort.current=null;
    try{await cancelAudio();}catch(e){hub.fail(errMsg(e));}
    session.current?.disconnect();session.current=null;connecting.current=false;setConnected(false);hub.clear();
  }
  async function connect(){
    if(connecting.current||session.current)return;
    if(!microphoneOptions(window).host){hub.fail("Open this page inside the official Even host. Ordinary Chrome has no G2 transport; typed input remains available.");return;}
    connecting.current=true;const abort=new AbortController();connectAbort.current=abort;
    try{
      const {connectEven}=await import("@/lib/even-bridge");
      const linked=await connectEven(HUB_SPEC,()=>({}),gesture=>{
        if(gesture==="double"){void cancelAudio().finally(()=>hub.gesture(gesture));return;}
        if(document.hidden)return;
        if(hub.state.phase==="recording"){if(gesture==="click")void stop();return;}
        hub.gesture(gesture);
      },undefined,{signal:abort.signal,menuOverride:menu,
        onDiagnostic:d=>{if(d.phase==="disconnected"&&session.current){const lost=session.current;session.current=null;lost.disconnect();hub.controller.suspend();hub.clear();void cancelAudio().catch(e=>hub.fail(errMsg(e)));setConnected(false);}},
        onMenuItem:id=>{
          if(id===50002){void stop();return;}
          if(id===50001){void start();return;}
          if(audio.current||hub.state.phase==="transcribing"){void cancelAudio().then(()=>hub.choose(id===50003?"home":id===50004?"screens":id===50005?"library":"cancel"));return;}
          void hub.choose(id===50003?"home":id===50004?"screens":id===50005?"library":"cancel");
        }});
      if(abort.signal.aborted){linked.disconnect();return;}
      session.current=linked;hub.controller.resume();setConnected(true);redraw(n=>n+1);
    }catch(e){hub.fail(errMsg(e));}finally{connecting.current=false;}
  }
  async function start(){
    if(!session.current){hub.fail("Connect the official Even host before starting the glasses microphone. Typed input is also available.");return;}
    if(!consentRef.current){hub.fail("Allow recording and transcription during setup first. Each Speak gesture then starts one recording.");return;}
    if(hub.state.phase!=="idle"||audio.current||hub.busy())return;
    if(hub.controller.view().busy||hub.controller.view().pending){hub.fail("Finishing an accepted app action. Start listening again when it completes.");return;}
    const version=++recordingVersion.current;hub.setPhase("requesting");
    const capture=createEvenAudioCapture(async()=>{
      const {loadEvenAudioBridge}=await import("@/lib/even-bridge");
      return loadEvenAudioBridge({reuseActivePage:true});
    },"glasses",e=>{void cancelAudio().finally(()=>hub.fail(errMsg(e)));},()=>{void stop();});
    audio.current=capture;
    try{
      const indicator=hub.frame();await session.current.update(undefined,indicator.label,indicator.text,indicator.svg);
      await capture.start(true);
      if(version!==recordingVersion.current)return;
      hub.setPhase("recording");
      stopTimer.current=setTimeout(()=>{void stop();},20000);
    }catch(e){audio.current=null;hub.fail(errMsg(e));}
  }
  async function stop(){
    const capture=audio.current;if(!capture||hub.state.phase!=="recording")return;
    audio.current=null;clearTimeout(stopTimer.current);
    const version=recordingVersion.current;hub.setPhase("transcribing");
    const abort=new AbortController();upload.current=abort;
    const timeout=setTimeout(()=>abort.abort(),120000);
    try{
      const blob=await capture.stop();
      if(version!==recordingVersion.current||!blob)return;
      if(blob.size<800)throw Error("No usable microphone audio was received. Check native microphone permission or use typed input.");
      const form=new FormData();form.append("consent",CONSENT_VERSION);form.append("source","even-glasses");form.append("audio",blob,"glasses.wav");
      const response=await manifestRequest(apiUrl("/manifest/transcribe"),{method:"POST",body:form,credentials:"include",signal:abort.signal});
      const data=await response.json();
      if(!response.ok)throw Error(data.error??"Transcription failed.");
      if(!data.text?.trim())throw Error("No words were heard. You can record again.");
      if(version!==recordingVersion.current)return;
      setText(data.text);hub.setPhase("idle");
      await session.current?.register(); // restore registration if the host changed its recording surface
      if(version===recordingVersion.current)await hub.submit(data.text);
    }catch(e){if(version===recordingVersion.current)hub.fail(errMsg(e));}
    finally{clearTimeout(timeout);if(upload.current===abort)upload.current=null;}
  }
  useEffect(()=>{
    mounted.current=true;
    const hide=()=>{if(document.hidden){void cancelAudio().catch(e=>hub.fail(errMsg(e)));hub.clear();}};
    const leave=()=>{void cancelAudio().catch(()=>{});session.current?.disconnect();session.current=null;};
    document.addEventListener("visibilitychange",hide);window.addEventListener("pagehide",leave);
    const tick=setInterval(()=>{if(mounted.current)redraw(n=>n+1);},500);
    if(native)void connect();
    return()=>{mounted.current=false;connectAbort.current?.abort();leave();hub.clear();clearInterval(tick);document.removeEventListener("visibilitychange",hide);window.removeEventListener("pagehide",leave);};
  },[]);
  useEffect(()=>{
    if(!session.current||!connected)return;
    void session.current.update(undefined,frame.label,frame.text,frame.svg).catch(e=>{session.current?.disconnect();session.current=null;setConnected(false);hub.fail(errMsg(e));});
  },[connected,frame.text,frame.svg,frame.label]);
  const Shell=native?Fragment:AppShell;
  return <Shell><div className="mb-6"><h1 className="text-3xl font-semibold">Manifest on your glasses</h1>
    <p className="mt-2 text-sm text-muted-foreground">Sign in, connect the official host and consent once during setup. Then use the host Menu → Speak to Manifest. Click stops a recording when the host forwards it; a 20-second safety limit also stops it.</p>
    {!native?<p className="mt-2 text-sm"><Link href="/pair-device">Pair installable Hub</Link> · <Link href="/settings">Account & OAuth setup</Link> · <Link href="/dashboard">Companion dashboard</Link>
      {state.active&&<> · <Link href={"/studio/"+state.active.id}>Open active app in Studio</Link> · <Link href={"/publish/"+state.active.id}>Private package downloads</Link></>}</p>:
      <p>Paired for this host session. Credentials are not saved on the host. <button onClick={native.onEnd}>End pairing</button>
        {!native.microphoneConsent&&" Recording was not authorized. Pair again to change consent; typed controls remain available."}</p>}</div>
    <GlassesHubPanel connected={connected} phase={state.phase} heading={state.heading} lines={state.lines} choices={state.choices} selected={state.selected}
      consent={consent} recordingLimitSeconds={20} onConsent={value=>{if(!native||native.microphoneConsent)setConsent(value);}} onChoose={id=>{void hub.choose(id);}} onConnect={()=>{void connect();}} onDisconnect={()=>{void disconnect();}}
      onStart={()=>{void start();}} onStop={()=>{void stop();}} text={text} onText={setText} onSubmit={()=>{void hub.submit(text);}} error={state.error} svg={frame.svg}/>
  </Shell>;
}
