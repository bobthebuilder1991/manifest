import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Star, Rocket, History, CalendarDays, FileCode2, CloudOff, Cloud, Loader2, Sparkles } from "lucide-react";
import {
  getGetAppQueryKey, useComposeApp, useGetApp, useGetVersions, useRollbackApp, useRunAppAction, useUpdateApp,
  type RuntimeInput,
} from "@workspace/api-client-react";
import { AppShell, ErrorPanel } from "@/components/manifest/app-shell";
import { RuntimePlayer } from "@/components/manifest/runtime-player";
import { VoicePrompt } from "@/components/manifest/voice-prompt";
import { CalendarPanel } from "@/components/manifest/calendar-panel";
import { Eyebrow } from "@/components/manifest/brand";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { apply, checkDefinition, clearLocal, loadLocal, saveLocal, type Records } from "@/lib/runtime";
import { errMsg, errStatus, relTime, useInvalidateApps } from "@/lib/api";
import { ErrorBoundary, type ErrorFallbackProps } from "@/components/error-boundary";
import {renderDiagnostic} from "@/lib/render-diagnostics";
import {RecoveryActions} from "@/components/manifest/recovery-actions";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

function RuntimeRecovery({error}:Pick<ErrorFallbackProps,"error">) {
  return <section className="min-w-0 rounded-xl border border-destructive/30 bg-card p-5" role="alert" data-testid="runtime-recovery">
    <h2 className="font-semibold">The saved app preview could not be displayed</h2>
    <p className="mt-2 text-sm">An edit may already have been saved. Check the version and conversation below; do not submit it again just to recover the preview.</p>
    <p className="mt-2 text-xs [overflow-wrap:anywhere]">Diagnostic: {renderDiagnostic(error)}</p>
    <RecoveryActions/>
  </section>;
}

export default function Studio() {
  const { id = "" } = useParams<{ id: string }>();
  const app = useGetApp(id, { query: { enabled: !!id, queryKey: getGetAppQueryKey(id) } });
  const versions = useGetVersions(id);
  const qc = useQueryClient();
  const invalidate = useInvalidateApps();
  const { toast } = useToast();

  const run = useRunAppAction();
  const actionQueue=useRef<Promise<unknown>>(Promise.resolve());
  const update = useUpdateApp();
  const rollback = useRollbackApp();
  const compose = useComposeApp();

  const [mode, setMode] = useState<"server" | "local">(typeof navigator !== "undefined" && !navigator.onLine ? "local" : "server");
  const [local, setLocal] = useState<Records | null>(null);
  const [pendingBlock, setPendingBlock] = useState<string | null>(null);
  const [runErr, setRunErr] = useState<string | null>(null);
  const [edit, setEdit] = useState("");
  const [editMsg, setEditMsg] = useState<{ kind: string; text: string; questions?: string[] } | null>(null);
  const [editErr, setEditErr] = useState<string | null>(null);
  const [editUncertain,setEditUncertain]=useState(false);
  const [recoveredEdit,setRecoveredEdit]=useState("");
  const editInFlight=useRef(false);
  const editBaseVersion=useRef<number|null>(null);
  const submittedEdit=useRef("");
  const [rollTo, setRollTo] = useState<number | null>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const off = () => setMode("local");
    window.addEventListener("offline", off);
    return () => window.removeEventListener("offline", off);
  }, []);

  useEffect(() => {
    if (mode === "local" && app.data && local === null) {
      setLocal(loadLocal(id)?.records ?? structuredClone(app.data.records ?? {}));
    }
  }, [mode, app.data, local, id]);

  useEffect(() => { chatEnd.current?.scrollIntoView({ block: "nearest" }); }, [app.data?.conversation.length]);

  if (app.isError) return <AppShell><ErrorPanel message={errMsg(app.error)} onRetry={() => app.refetch()} /></AppShell>;
  if (app.isLoading || !app.data) {
    return (
      <AppShell>
        <div className="h-10 w-64 animate-pulse rounded bg-muted" />
        <div className="mt-8 grid gap-6 xl:grid-cols-2"><div className="aspect-[2/1] animate-pulse rounded-2xl bg-muted" /><div className="h-72 animate-pulse rounded-2xl bg-muted" /></div>
      </AppShell>
    );
  }
  const a = app.data;
  const def = checkDefinition(a.spec);
  const records = mode === "local" ? local ?? {} : (a.records as Records);

  function onAction(input: RuntimeInput, trace?: import("@workspace/manifest-runtime").HudTraceSink):Promise<Records> {
    const execute=async():Promise<Records>=>{
    setRunErr(null);
    if (mode === "local") {
      try {
        const next = apply(a.spec, loadLocal(id)?.records ?? local ?? {}, input, Date.now());
        setLocal(next);
        saveLocal(id, next);
        trace?.("persistence.response", {mode:"local",result:"saved"});
        return next;
      } catch (e) { setRunErr(errMsg(e)); throw e; }
    }
    setPendingBlock(input.blockId ?? input.collectionId ?? input.action);
    trace?.("persistence.request", {mode:"server",action:input.action,blockId:input.blockId,result:"pending"});
    try {
      const next=await run.mutateAsync({id,data:input});
      const latest=qc.setQueryData<typeof next>(getGetAppQueryKey(id),current=>
        current&&current.version>next.version?current:next);
      trace?.("persistence.response", {mode:"server",result:"saved",version:next.version});
      return (latest??next).records as Records;
    } catch(e) {
      trace?.("persistence.response", {mode:"server",result:"rejected"});
      setRunErr(`Not saved: ${errMsg(e)} Switch to local-only mode to keep using the tool offline.`);
      throw e;
    } finally {setPendingBlock(null);}
    };
    const result=actionQueue.current.then(execute,execute);
    actionQueue.current=result.catch(()=>{});
    return result;
  }

  function sendEdit() {
    if(editInFlight.current||editUncertain||edit.trim().length<3)return;
    editInFlight.current=true;
    editBaseVersion.current=a.version;
    setEditErr(null);
    const text = edit.trim();
    submittedEdit.current=text;
    // The server resolves the owned app, canonical definition and conversation from the database.
    // Do not send a potentially stale client copy as model context.
    compose.mutate({ data: { prompt: text, appId: id } }, {
      onSuccess: (res) => {
        setEdit("");
        setRecoveredEdit("");
        setEditMsg({ kind: res.kind, text: res.message, questions: res.questions });
        if (res.app) qc.setQueryData(getGetAppQueryKey(id), res.app);
        invalidate(id);
      },
      onError: (e) => {
        const uncertain=errStatus(e)===undefined||(errStatus(e)??0)>=500;
        setEditUncertain(uncertain);
        setEditErr(errMsg(e, "The builder could not confirm that edit.")+(uncertain?" The response does not prove whether it saved. Check the latest saved version before applying another change.":""));
      },
      onSettled:()=>{editInFlight.current=false;},
    });
  }
  async function checkSavedEdit() {
    const previousRequest=submittedEdit.current;
    const latest=await app.refetch();
    if(latest.isSuccess&&latest.data) {
      setEditUncertain(false);
      setEditErr(null);
      setRecoveredEdit(previousRequest);
      setEdit(current=>current.trim()===previousRequest?"":current);
      void versions.refetch();
      setEditMsg({kind:"checked",text:latest.data.version>(editBaseVersion.current??latest.data.version)
        ?`A newer version (v${latest.data.version}) is saved. Review it and the conversation before applying another change. The previous request was not resent.`
        :`Latest saved version is v${latest.data.version}. Review it before choosing whether to submit a new edit. The previous request was not resent.`});
    }
  }

  return (
    <AppShell>
      <div className="rise mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <Eyebrow className="text-accent">Studio · {a.category} · v{a.version}</Eyebrow>
          <h1 className="mt-2 truncate text-[2.2rem] font-semibold leading-tight" data-testid="text-app-name">{a.name}</h1>
          <p className="mt-1 max-w-2xl text-[15px] text-muted-foreground">{a.description}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" className="rounded-full" disabled={update.isPending} onClick={() => update.mutate({ id, data: { favorite: !a.favorite } }, { onSuccess: () => invalidate(id), onError: (e) => toast({ title: "Could not update", description: errMsg(e), variant: "destructive" }) })} data-testid="button-favorite">
            <Star className={cn("mr-1.5 h-4 w-4", a.favorite && "fill-accent text-accent")} />{a.favorite ? "Favorited" : "Favorite"}
          </Button>
          <Link href={`/publish/${id}`} className="inline-flex items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground" data-testid="link-publish"><Rocket className="mr-1.5 h-4 w-4" />Publish</Link>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-full border border-border bg-card p-1 text-[13px]">
          <button type="button" onClick={() => setMode("server")} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1", mode === "server" && "bg-primary text-primary-foreground")} data-testid="button-mode-server"><Cloud className="h-3.5 w-3.5" />Saved to account</button>
          <button type="button" onClick={() => setMode("local")} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1", mode === "local" && "bg-amber-500 text-white")} data-testid="button-mode-local"><CloudOff className="h-3.5 w-3.5" />Local only</button>
        </div>
        {mode === "local" && (
          <button type="button" onClick={() => { clearLocal(id); setLocal(structuredClone(a.records ?? {})); }} className="text-[12.5px] text-muted-foreground underline-offset-2 hover:underline" data-testid="button-reset-local">Reset local copy from account</button>
        )}
      </div>
      {runErr && <p className="mb-3 text-[13px] text-destructive" role="alert">{runErr}</p>}

      <ErrorBoundary resetKey={`${id}:${a.version}`} FallbackComponent={RuntimeRecovery}>
      {def.ok?<RuntimePlayer
        spec={a.spec} permissions={a.permissions} records={records} onAction={onAction} pendingBlock={pendingBlock}
        appId={id} onCommandSaved={next=>{qc.setQueryData(getGetAppQueryKey(id),next);}}
        modeTone={mode === "server" ? "server" : "local"}
        modeLabel={mode === "server" ? "Account" : "Local only"}
        modeDetail={mode === "server" ? "Each action is saved to your account by the server before the value updates." : "Changes stay in this browser. They are not synced and will not reach your account automatically."}
      />:<RuntimeRecovery error={Object.assign(new Error("Definition cannot be displayed safely"),{name:"DefinitionValidationError"})}/>}
      </ErrorBoundary>

      <div className="mt-10 grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="min-w-0">
          <div className="mb-3 flex items-center gap-2"><Sparkles className="h-4 w-4 text-accent" /><h2 className="text-xl font-semibold">Change it by talking</h2></div>
          <div className="max-h-[380px] min-w-0 space-y-3 overflow-y-auto rounded-2xl border border-border bg-secondary/40 p-4 [overflow-wrap:anywhere]" data-testid="panel-conversation">
            {a.conversation.length === 0 && <p className="text-sm text-muted-foreground">No conversation saved yet.</p>}
            {a.conversation.map((m, i) => (
              <div key={i} className={m.role === "user" ? "ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-[14px] text-primary-foreground" : "max-w-[92%] rounded-2xl rounded-bl-sm bg-card px-4 py-2.5 text-[14px] leading-relaxed"}>{m.content}</div>
            ))}
            <div ref={chatEnd} />
          </div>
          {editMsg && (
            <div className={cn("mt-3 rounded-xl border p-3 text-[13.5px]", editMsg.kind === "clarification" ? "border-accent/40 bg-accent/5" : "border-emerald-700/30 bg-emerald-700/5")} data-testid="text-edit-result">
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">{editMsg.kind === "clarification" ? "Needs a detail" : editMsg.kind==="checked"?"Saved version checked":"Applied"}</span>
              <div className="mt-1">{editMsg.text}</div>
              {editMsg.questions?.length ? <ul className="mt-1 list-disc pl-5">{editMsg.questions.map((q, i) => <li key={i}>{q}</li>)}</ul> : null}
            </div>
          )}
          <VoicePrompt value={edit} onChange={setEdit} onSubmit={sendEdit} pending={compose.isPending} submissionDisabled={editUncertain} pendingLabel="Editing" submitLabel="Apply change" compact className="mt-3 min-w-0" placeholder="Make the timer 25 minutes. Add a screen for follow-ups..." testId="edit" />
          {editErr && <p className="mt-2 text-[13px] text-destructive" role="alert">{editErr}</p>}
          {editUncertain&&<Button variant="outline" className="mt-2" onClick={()=>void checkSavedEdit()} data-testid="check-saved-edit">Check latest saved version</Button>}
          {recoveredEdit&&<details className="mt-3 rounded-lg border border-border p-3 text-sm [overflow-wrap:anywhere]" data-testid="recovered-edit">
            <summary>Previous request—not resent</summary>
            <p className="mt-2 whitespace-pre-wrap">{recoveredEdit}</p>
            <Button variant="outline" className="mt-2 max-w-full" disabled={compose.isPending||!!edit.trim()}
              onClick={()=>{setEdit(recoveredEdit);setRecoveredEdit("");}} data-testid="restore-recovered-edit">Use as a new edit</Button>
            <p className="mt-2 text-xs text-muted-foreground">Review the saved version and conversation first. Restoring this text does not submit it.</p>
          </details>}
        </section>

        <section className="min-w-0">
          <Tabs defaultValue="versions">
            <TabsList className="grid h-auto w-full grid-cols-3 rounded-full">
              <TabsTrigger value="versions" className="min-w-0 rounded-full px-1.5 text-xs sm:px-3 sm:text-sm" data-testid="tab-versions"><History className="mr-1 h-3.5 w-3.5 shrink-0" />Versions</TabsTrigger>
              <TabsTrigger value="calendar" className="min-w-0 rounded-full px-1.5 text-xs sm:px-3 sm:text-sm" data-testid="tab-calendar"><CalendarDays className="mr-1 h-3.5 w-3.5 shrink-0" />Calendar</TabsTrigger>
              <TabsTrigger value="definition" className="min-w-0 rounded-full px-1.5 text-xs sm:px-3 sm:text-sm" data-testid="tab-definition"><FileCode2 className="mr-1 h-3.5 w-3.5 shrink-0" />Definition</TabsTrigger>
            </TabsList>
            <TabsContent value="versions" className="mt-4">
              {versions.isLoading ? <div className="h-40 animate-pulse rounded-xl bg-muted" /> : versions.isError ? <ErrorPanel message={errMsg(versions.error)} onRetry={() => versions.refetch()} /> : (
                <ol className="relative space-y-1 border-l border-border pl-5">
                  {[...(versions.data ?? [])].sort((x, y) => y.version - x.version).map((v) => (
                    <li key={v.version} className="relative rounded-lg p-2.5 hover:bg-muted/60" data-testid={`row-version-${v.version}`}>
                      <span className={cn("absolute -left-[26px] top-4 h-2.5 w-2.5 rounded-full border-2 border-background", v.version === a.version ? "bg-accent" : "bg-muted-foreground/40")} />
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-mono text-[12px]">v{v.version} {v.version === a.version && <span className="text-accent">current</span>}</div>
                          <div className="truncate text-[13.5px]">{v.note}</div>
                          <div className="text-[11.5px] text-muted-foreground">{relTime(v.createdAt)}</div>
                        </div>
                        {v.version !== a.version && <Button size="sm" variant="outline" onClick={() => setRollTo(v.version)} data-testid={`button-rollback-${v.version}`}>Restore</Button>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </TabsContent>
            <TabsContent value="calendar" className="mt-4"><CalendarPanel app={a} /></TabsContent>
            <TabsContent value="definition" className="mt-4">
              <div className={cn("mb-3 rounded-lg px-3 py-2 text-[13px]", def.ok ? "bg-emerald-700/10 text-emerald-800" : "bg-destructive/10 text-destructive")} data-testid="status-definition">
                {def.ok ? "Definition passes the shared runtime check." : `Definition issues: ${def.issues.join("; ")}`}
              </div>
              <pre className="max-h-[360px] max-w-full overflow-auto rounded-xl bg-[hsl(226_30%_12%)] p-4 font-mono text-[11.5px] leading-relaxed text-[hsl(40_30%_88%)]">{JSON.stringify(a.spec, null, 2)}</pre>
            </TabsContent>
          </Tabs>
        </section>
      </div>

      <AlertDialog open={rollTo !== null} onOpenChange={(o) => !o && setRollTo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore version {rollTo}?</AlertDialogTitle>
            <AlertDialogDescription>The definition goes back to v{rollTo}. This is saved as a new version, so you can return to the current one later.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => rollTo && rollback.mutate({ id, data: { version: rollTo } }, {
              onSuccess: (next) => { qc.setQueryData(getGetAppQueryKey(id), next); invalidate(id); toast({ title: `Restored v${rollTo}` }); },
              onError: (e) => toast({ title: "Rollback failed", description: errMsg(e), variant: "destructive" }),
            })} data-testid="button-confirm-rollback">{rollback.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Restore"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
