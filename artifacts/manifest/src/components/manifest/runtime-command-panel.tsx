import {useEffect,useState,useRef} from "react";
import {useLocation} from "wouter";
import {usePlanHostedRuntimeCommand,useExecuteHostedRuntimeCommand,useGetCalendarConnection,getGetAppCalendarQueryKey,getGetCalendarConnectionQueryKey,type ManifestApp,type RuntimeCommandPlan,type ChatMessage} from "@workspace/api-client-react";
import {useQueryClient} from "@tanstack/react-query";
import {calendarPresentationModel,type SemanticPresentation} from "@workspace/manifest-runtime";
import {VoicePrompt} from "./voice-prompt";
import {Button} from "@/components/ui/button";
import {errMsg} from "@/lib/api";

export function RuntimeCommandPanel({appId,screenId,disabled,onSaved,onNavigate,beforeRecording,onCalendarHud}:{
  appId:string;screenId:string;disabled:boolean;onSaved:(app:ManifestApp)=>void;onNavigate:(id:string)=>void;
  beforeRecording?:(source:import("@/lib/dictation-audio").AudioSource)=>void;
  onCalendarHud?:(presentation:SemanticPresentation|null)=>void;
}){
  const [text,setText]=useState(""),[thread,setThread]=useState<ChatMessage[]>([]);
  const [review,setReview]=useState<RuntimeCommandPlan|null>(null);
  const [message,setMessage]=useState(""),[error,setError]=useState("");
  const [calendarResult,setCalendarResult]=useState<SemanticPresentation|null>(null);
  const qc=useQueryClient();
  const calendar=useGetCalendarConnection({query:{retry:false,refetchInterval:15000}});
  const plan=usePlanHostedRuntimeCommand(),execute=useExecuteHostedRuntimeCommand();
  const executing=useRef(false);
  const [,navigate]=useLocation();
  useEffect(()=>{setReview(null);setThread([]);setMessage("");setError("");setCalendarResult(null);onCalendarHud?.(null);},[appId]);
  useEffect(()=>{
    if(calendar.data&&!calendar.data.connected){setCalendarResult(null);onCalendarHud?.(null);}
  },[calendar.data?.connected]);
  async function submit(){
    setError("");setMessage("");setReview(null);setCalendarResult(null);onCalendarHud?.(null);
    const command=text.trim();
    try{
      const result=await plan.mutateAsync({id:appId,data:{command,activeScreenId:screenId,messages:thread,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone}});
      setMessage(result.message+(result.question?` ${result.question}`:""));
      setThread(t=>[...t,{role:"user" as const,content:command},{role:"assistant" as const,content:result.message+(result.question??"")}].slice(-8));
      setText("");
      if(result.status==="ready")setReview(result);
    }catch(e){setError(errMsg(e));}
  }
  async function confirm(){
    if(!review?.planToken||executing.current)return;
    executing.current=true;
    setError("");setMessage("");
    try{
      const result=await execute.mutateAsync({id:appId,data:{planToken:review.planToken,confirmed:true}});
      if(result.calendarPresentation?.kind==="eventCreated"&&result.calendarPresentation.verifiedSaved)
        window.dispatchEvent(new window.CustomEvent("manifest:calendar-updated",{detail:{appId}}));
      onSaved(result.app);onNavigate(result.finalScreenId);
      if(review.steps.some(s=>s.kind==="calendarCreate"||s.kind==="calendarRead")){
        setCalendarResult(result.calendarPresentation?calendarPresentationModel(result.calendarPresentation):null);
        void qc.invalidateQueries({queryKey:getGetAppCalendarQueryKey(appId)});
        void qc.invalidateQueries({queryKey:getGetCalendarConnectionQueryKey()});
      }
      setMessage(result.querySummaries.length?result.querySummaries.join("\n\n"):result.message);setReview(null);setThread([]);
      if(result.navigateToHub)navigate("/dashboard");
    }catch(e){setReview(null);setError(errMsg(e));}
    finally{executing.current=false;}
  }
  async function cancel(){
    const token=review?.planToken;setReview(null);setMessage("Command cancelled. Nothing was executed.");
    if(token)try{
      await execute.mutateAsync({id:appId,data:{planToken:token,confirmed:false,cancelled:true}});
    }catch{setError("Cancellation could not be confirmed. Do not run the old review; it expires automatically.");}
  }
  return <section className="mt-5 min-w-0 space-y-3 rounded-xl border border-border p-4 [overflow-wrap:anywhere]" data-testid="runtime-command-panel">
    <h2 className="font-semibold">Use this app by talking or typing</h2>
    <p className="text-xs" data-testid="runtime-calendar-status">{calendar.data?.connected
      ?"Personal Google Calendar connected. Optional read/write access is controlled in this app’s Calendar tab."
      :calendar.data?.configured?"Calendar is not connected. Connect your own account in Settings to use Calendar tools."
      :calendar.isPending?"Checking Calendar connection…":"Calendar tools are not configured or connection status is unavailable."}</p>
    <p className="text-xs text-muted-foreground">Operate your saved app, not its design. Commands use your app definition and relevant records with the AI service. Every proposed plan is reviewed before execution. Online account mode required; manual controls remain available. No always-on microphone.</p>
    <VoicePrompt value={text} onChange={setText} onSubmit={()=>void submit()}
      label="What would you like to do in this app?" submitLabel="Review command" pendingLabel="Interpreting"
      pending={plan.isPending||execute.isPending||disabled} voiceEnabled={!disabled}
      beforeRecording={beforeRecording} compact testId="runtime-command" minLength={2}
      placeholder="Add three observations, start the timer, then show history…"/>
    {message&&<p className="max-w-full whitespace-pre-wrap break-words text-sm" role="status">{message}</p>}
    {review&&<div className="rounded-lg border border-accent p-3 text-sm" data-testid="runtime-command-review">
      <ol className="list-decimal pl-5">{review.steps.map((s,i)=><li key={i}>{s.label}
        {s.kind==="calendarCreate"&&<dl className="my-2 rounded border p-2 text-xs" data-testid="calendar-command-details">
          <div>Title: {s.summary}</div><div>Date/start: {s.startLocal?.replace("T"," ")}</div>
          <div>End: {s.endLocal?.replace("T"," ")}</div><div>Timezone: {s.timeZone}</div>
          <div>Calendar: your primary Google Calendar</div><div>No invitations. One-use confirmation. No write until Confirm and run. App Undo cannot undo a Calendar event.</div>
        </dl>}
        {s.kind==="calendarRead"&&<p className="text-xs">Primary Calendar · {s.timeMin} – {s.timeMax} · {s.timeZone}{s.query?` · Search: ${s.query}`:""}</p>}
        {s.action?.values&&<dl className="ml-2 text-xs">{Object.entries(s.action.values).map(([key,value])=><div key={key}><dt className="inline">{key.replaceAll("_"," ")}: </dt><dd className="inline break-words">{JSON.stringify(value)}</dd></div>)}</dl>}
        {s.action?.adjustments&&<dl className="ml-2 text-xs">{Object.entries(s.action.adjustments).map(([key,value])=><div key={key}><dt className="inline">Change {key.replaceAll("_"," ")} by: </dt><dd className="inline">{value>0?"+":""}{value}</dd></div>)}</dl>}
      </li>)}</ol>
      {review.requiresConfirmation&&<p className="mt-2 font-medium">Confirmation required: {review.confirmationReasons.join("; ")}</p>}
      <div className="mt-3 flex gap-2"><Button disabled={execute.isPending||disabled} onClick={()=>void confirm()} data-testid="confirm-runtime-command">Confirm and run</Button>
        <Button variant="outline" disabled={execute.isPending} onClick={()=>void cancel()}>Cancel</Button></div>
    </div>}
    {calendarResult&&onCalendarHud&&<div className="text-xs">
      <p>Calendar results stay private until you choose to display them. Up/down selects events; click opens full details. Clears after 60 seconds idle or five minutes total.</p>
      <Button variant="outline" size="sm" onClick={()=>onCalendarHud(calendarResult)} data-testid="show-calendar-hud">Show Calendar result on glasses</Button>
      <Button variant="ghost" size="sm" onClick={()=>onCalendarHud(null)}>Hide Calendar result</Button>
    </div>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}
