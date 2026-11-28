import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, RotateCcw, Play, Pause, Check, ChevronRight, Glasses, Unplug, Loader2 } from "lucide-react";
import type { AppSpec, Block, RuntimeInput } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HudPreview } from "./hud-preview";
import { activeWarnings, blockValue, canUndo, checklistChecked, formatValue, render, timerRunning, visible, type Records } from "@/lib/runtime";
import { bridgeAvailable, connectWithTimeout, type EvenSession, type Gesture } from "@/lib/bridge";
import { cn } from "@/lib/utils";
import { hasPendingTimerEffects } from "@workspace/manifest-runtime";
import { rs } from "@/lib/runtime";
import { CollectionQueryControls } from "./collection-query-controls";

type Props = {
  spec: AppSpec;
  records: Records;
  onAction: (input: RuntimeInput) => void;
  pendingBlock?: string | null;
  modeLabel: string;
  modeTone: "server" | "local" | "session";
  modeDetail: string;
  allowHardware?: boolean;
};

export function RuntimePlayer({ spec, records, onAction, pendingBlock, modeLabel, modeTone, modeDetail, allowHardware = true }: Props) {
  const screens = spec.screens ?? [];
  const [screenId, setScreenId] = useState(screens[0]?.id ?? "");
  const [now, setNow] = useState(Date.now());
  const [focus,setFocus]=useState(0);
  const screen = screens.find((s) => s.id === screenId) ?? screens[0];
  const targets=(screen?.blocks??[]).filter(b=>visible(b,records)).flatMap(b=>
    b.type==="checklist" ? (b.items??[]).map((label,index)=>({block:b,label,index})) :
    ["counter","timer","navigation"].includes(b.type) ? [{block:b,label:b.label,index:undefined as number|undefined}] : []);
  const focusLabel=targets[focus]?.label;
  useEffect(()=>setFocus(0),[screenId]);

  useEffect(() => {
    if (!screens.some((s) => s.id === screenId) && screens[0]) setScreenId(screens[0].id);
  }, [screens, screenId]);

  const hasTimer = screens.some((s) => s.blocks.some((b) => b.type === "timer"));
  const hasDates=spec.collections?.some(collection=>collection.fields.some(field=>["date","datetime"].includes(field.type)));
  useEffect(() => {
    if (!hasTimer&&!hasDates) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [hasTimer,hasDates]);
  useEffect(()=>{
    if(!pendingBlock&&hasPendingTimerEffects(rs(spec),records,now))onAction({action:"tick",actionId:crypto.randomUUID()});
  },[now,records,spec,pendingBlock]);

  // hardware session
  const [session, setSession] = useState<EvenSession | null>(null);
  const [hwState, setHwState] = useState<"idle" | "connecting" | "error">("idle");
  const [hwError, setHwError] = useState<string | null>(null);
  const recordsRef = useRef(records);
  recordsRef.current = records;
  const screenRef = useRef(screen?.id);
  screenRef.current = screen?.id;
  const screensRef = useRef(screens);
  screensRef.current = screens;

  const onGesture = (g: Gesture) => {
    const list = screensRef.current;
    const idx = list.findIndex((s) => s.id === screenRef.current);
    if (g === "up") {
      if(focus>0)setFocus(focus-1);
      else if(list.length)setScreenId(list[(idx+list.length-1)%list.length].id);
    }
    if (g === "down") {
      if(focus<targets.length-1)setFocus(focus+1);
      else if(list.length)setScreenId(list[(idx+1)%list.length].id);
    }
    if (g === "double" && list[0]) setScreenId(list[0].id);
    if (g === "click") {
      if(pendingBlock)return;
      const target=targets[focus];
      if(!target)return;
      const block=target.block;
      if(block.type==="navigation"&&block.target)setScreenId(block.target);
      if(block.type==="counter")onAction({blockId:block.id,action:"increment"});
      if(block.type==="timer")onAction({blockId:block.id,action:timerRunning(undefined,records[block.id])?"pause":"start"});
      if(block.type==="checklist")onAction({blockId:block.id,action:"toggle",index:target.index});
    }
  };
  const gestureRef = useRef(onGesture);
  gestureRef.current = onGesture;

  useEffect(() => {
    if (session) session.update(screen?.id,focusLabel).catch((e) => setHwError(e instanceof Error?e.message:"Display update failed"));
  }, [session, screen?.id, records, now,focusLabel]);
  useEffect(()=>{setSession(null);setHwState("idle");},[spec]);
  useEffect(() => () => session?.disconnect(), [session]);

  async function connect() {
    setHwState("connecting");
    setHwError(null);
    try {
      const s = await connectWithTimeout(spec, () => recordsRef.current, (g) => gestureRef.current(g));
      setSession(s);
      setHwState("idle");
    } catch (e) {
      setHwState("error");
      setHwError(e instanceof Error ? e.message : "Connection failed.");
    }
  }

  const hudLines=(screen ? render(spec, records, screen.id, now) : "NO SCREENS DEFINED").split("\n");
  if(focusLabel)hudLines[1]=`> ${focusLabel.slice(0,44)}`;
  const hudText=hudLines.join("\n");
  const warnings=activeWarnings(spec as never,records,now);
  const blocks = useMemo(() => (screen?.blocks ?? []).filter((b) => visible(b, records)), [screen, records]);

  const toneCls = {
    server: "border-emerald-700/30 bg-emerald-700/10 text-emerald-800 dark:text-emerald-300",
    local: "border-amber-600/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    session: "border-border bg-muted text-muted-foreground",
  }[modeTone];

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div>
        <HudPreview text={hudText} caption={`Running · ${screen?.title ?? ""}`} />
        {screens.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {screens.map((s) => (
              <button
                key={s.id} type="button" onClick={() => setScreenId(s.id)}
                className={cn("rounded-full border px-3 py-1 font-mono text-[11.5px] transition-colors", s.id === screen?.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")}
                data-testid={`button-screen-${s.id}`}
              >{s.title}</button>
            ))}
          </div>
        )}
        {allowHardware && (
          <div className="mt-4 rounded-xl border border-dashed border-border p-3.5 text-[13px]">
            <div className="flex flex-wrap items-center gap-3">
              <Glasses className="h-4 w-4 text-muted-foreground" />
              <span className="flex-1 text-muted-foreground">
                {session ? "Bridge active. Swipe to focus or change screens; press activates the focused control. Forms use the companion. Root double press opens system exit." : "Glasses are never connected automatically."}
              </span>
              {session ? (
                <Button size="sm" variant="outline" onClick={() => { session.disconnect(); setSession(null); }} data-testid="button-disconnect-glasses"><Unplug className="mr-1.5 h-3.5 w-3.5" />Disconnect</Button>
              ) : (
                <Button size="sm" variant="outline" disabled={!bridgeAvailable || hwState === "connecting"} onClick={connect} data-testid="button-connect-glasses">
                  {hwState === "connecting" ? <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />Waiting up to 20s</> : "Connect Even G2"}
                </Button>
              )}
            </div>
            {!bridgeAvailable && <div className="mt-2 text-[12px] text-muted-foreground">The hardware bridge is not part of this build yet.</div>}
            {hwError && <div className="mt-2 text-[12px] text-destructive" data-testid="text-hardware-error">Bridge operation failed: {hwError}</div>}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-card-border bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="font-display text-[15px] font-semibold">{screen?.title ?? "No screen"}</div>
          <div className="flex items-center gap-2">
            {canUndo(records) && <Button size="sm" variant="outline" disabled={Boolean(pendingBlock)} onClick={()=>onAction({action:"undo"})} data-testid="button-undo">Undo</Button>}
            <span className={cn("rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] uppercase tracking-wider", toneCls)} title={modeDetail} data-testid="status-runtime-mode">{modeLabel}</span>
          </div>
        </div>
        <div className="px-4 pt-2 text-[12px] text-muted-foreground">{modeDetail}</div>
        {warnings.length>0 && <div className="space-y-2 px-4 pt-3" aria-live="polite">
          {warnings.map(w=><div key={w.id} className="flex items-center gap-3 rounded-xl border border-amber-600/40 bg-amber-500/10 px-3 py-2 text-[13px]" role="alert" data-testid="runtime-warning">
            <span className="flex-1">{w.message}</span>
            <button type="button" className="text-xs underline" onClick={()=>onAction({action:"dismissNotice",noticeId:w.id})}>Dismiss</button>
          </div>)}
        </div>}
        <div className="divide-y divide-border">
          {blocks.length === 0 && <div className="p-6 text-sm text-muted-foreground">Nothing visible on this screen right now.</div>}
          {blocks.map((b) => (
            <BlockControl key={b.id} spec={spec} block={b} records={records} now={now} onAction={onAction} pending={pendingBlock === b.id || pendingBlock === b.collectionId} onNavigate={setScreenId} />
          ))}
        </div>
      </div>
    </div>
  );
}

function BlockControl({ spec, block, records, now, onAction, pending, onNavigate }: { spec: AppSpec; block: Block; records: Records; now: number; onAction: (i: RuntimeInput) => void; pending: boolean; onNavigate: (id: string) => void }) {
  const v = blockValue(block, records, now, spec);
  const raw = records[block.id];
  const label = <div className="mb-2 flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">{block.label}{pending && <Loader2 className="h-3 w-3 animate-spin" />}</div>;
  const act = (action: RuntimeInput["action"], extra: Partial<RuntimeInput> = {}) => onAction({ blockId: block.id, action, ...extra });

  switch (block.type) {
    case "text":
      return <div className="px-4 py-3.5">{label}<p className="text-[14.5px] leading-relaxed">{block.text}</p></div>;
    case "counter":
    case "timer": {
      const running = block.type === "timer" && timerRunning(v, raw);
      return (
        <div className="px-4 py-3.5">
          {label}
          <div className="flex items-center gap-3">
            <span className="mr-auto font-mono text-3xl tabular-nums" data-testid={`text-value-${block.id}`}>{formatValue(block, v)}</span>
            {block.type === "counter" ? (
              <>
                <Button size="icon" variant="outline" disabled={pending} onClick={() => act("decrement")} data-testid={`button-decrement-${block.id}`}><Minus className="h-4 w-4" /></Button>
                <Button size="icon" disabled={pending} onClick={() => act("increment")} data-testid={`button-increment-${block.id}`}><Plus className="h-4 w-4" /></Button>
              </>
            ) : running ? (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => act("pause")} data-testid={`button-pause-${block.id}`}><Pause className="mr-1 h-4 w-4" />Pause</Button>
            ) : (
              <Button size="sm" disabled={pending} onClick={() => act("start")} data-testid={`button-start-${block.id}`}><Play className="mr-1 h-4 w-4" />Start</Button>
            )}
            <Button size="icon" variant="ghost" disabled={pending} onClick={() => act("reset")} title="Reset" data-testid={`button-reset-${block.id}`}><RotateCcw className="h-4 w-4" /></Button>
          </div>
        </div>
      );
    }
    case "checklist":
      return (
        <div className="px-4 py-3.5">
          {label}
          <ul className="space-y-1">
            {(block.items ?? []).map((item, i) => {
              const done = checklistChecked(v, raw, i);
              return (
                <li key={i}>
                  <button type="button" disabled={pending} onClick={() => act("toggle", { index: i })} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-[14px] hover:bg-muted" data-testid={`button-toggle-${block.id}-${i}`}>
                    <span className={cn("flex h-5 w-5 items-center justify-center rounded-md border", done ? "border-primary bg-primary text-primary-foreground" : "border-input")}>{done && <Check className="h-3.5 w-3.5" />}</span>
                    <span className={cn(done && "text-muted-foreground line-through")}>{item}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      );
    case "form":
      return <FormBlock block={block} value={v} pending={pending} label={label} onSubmit={(values) => act("submit", { values })} />;
    case "calculation":
      return (
        <div className="px-4 py-3.5">
          {label}
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-3xl tabular-nums" data-testid={`text-value-${block.id}`}>{block.operation==="rate_per_minute"&&typeof v==="number"?`${v.toFixed(2)}/min`:formatValue(block, v)}</span>
            <span className="font-mono text-[11px] text-muted-foreground">{block.operation} of {(block.operands ?? []).join(", ")}</span>
          </div>
        </div>
      );
    case "aggregate": {
      const rows=Array.isArray(v)?v as Array<{key:string;label:string;value:number;total:number}>:null;
      const display=(n:number)=>block.aggregate==="percent"?`${n.toFixed(1)}%`:block.operation==="rate_per_minute"?`${n.toFixed(2)}/min`:String(n);
      return <div className="px-4 py-3.5">{label}{rows
        ? <ul className="space-y-1">{rows.map(r=><li key={r.key} className="flex justify-between gap-3"><span>{r.label}</span><span className="font-mono">{display(r.value)}{block.aggregate==="percent"&&<span className="ml-2 text-xs text-muted-foreground">({r.total})</span>}</span></li>)}</ul>
        : <div className="font-mono text-2xl" data-testid={`text-value-${block.id}`}>{display(Number(v)||0)}</div>}
      </div>;
    }
    case "collectionList": {
      const collection=spec.collections?.find(c=>c.id===block.collectionId);
      if(!collection)return <div className="px-4 py-3.5 text-sm text-destructive">Collection unavailable.</div>;
      const rows=(Array.isArray(v)?v:[]) as Array<Record<string,unknown>>;
      const fields=(block.displayFields?.length?block.displayFields:collection.fields.slice(0,3).map(f=>f.key));
      return <div className="px-4 py-3.5">{label}
        <CollectionQueryControls key={`${block.id}:${JSON.stringify((records.__manifestQueries as Record<string,unknown>|undefined)?.[block.id]??{})}`} spec={spec} block={block} records={records} now={now} pending={pending} onAction={onAction}/>
        {rows.length===0?<p className="text-sm text-muted-foreground">No matching records. Change filters or add a record.</p>:<ul className="space-y-2">
          {rows.map(row=><CollectionRow key={String(row.id)} row={row} fields={fields} collection={collection} spec={spec} records={records} onAction={onAction} pending={pending}/>)}
        </ul>}
      </div>;
    }
    case "recordForm": {
      const collection=spec.collections?.find(c=>c.id===block.collectionId);
      if(!collection)return <div className="px-4 py-3.5 text-sm text-destructive">Collection unavailable.</div>;
      const currentRows=(records.__manifestCollections as Record<string,Array<Record<string,unknown>>>|undefined)?.[collection.id]??[];
      return <div className="px-4 py-3.5">{label}
        <CollectionRecordForm key={`${collection.id}:${currentRows.length}`} collection={collection} spec={spec} records={records} pending={pending} submitLabel="Add record"
          onSave={(values)=>onAction({action:"recordCreate",collectionId:collection.id,values:values as RuntimeInput["values"],actionId:crypto.randomUUID()})}/>
      </div>;
    }
    case "navigation":
      return (
        <div className="px-4 py-3.5">
          <button type="button" onClick={() => block.target && onNavigate(block.target)} className="flex w-full items-center justify-between rounded-lg border border-border px-3 py-2.5 text-[14px] hover:bg-muted" data-testid={`button-nav-${block.id}`}>
            {block.label}<ChevronRight className="h-4 w-4" />
          </button>
        </div>
      );
    default:
      return null;
  }
}

function CollectionRow({row,fields,collection,spec,records,onAction,pending}:{row:Record<string,unknown>;fields:string[];collection:NonNullable<AppSpec["collections"]>[number];spec:AppSpec;records:Records;onAction:(i:RuntimeInput)=>void;pending:boolean}){
  const [editing,setEditing]=useState(false);
  const recordId=String(row.id);
  return <li className="rounded-xl border border-border p-3" data-testid={`collection-row-${recordId}`}>
    <div className="flex flex-wrap items-start gap-2">
      <div className="grid flex-1 gap-1 sm:grid-cols-2">{fields.map(key=>{
        const field=collection.fields.find(f=>f.key===key);
        return <div key={key} className="min-w-0 text-[13px]"><span className="text-muted-foreground">{field?.label??key}: </span><span className="break-words">{formatCollectionValue(field,row[key],spec,records)}</span></div>;
      })}</div>
      <div className="flex gap-1">
        <Button size="sm" variant="ghost" disabled={pending} onClick={()=>setEditing(v=>!v)}>{editing?"Cancel":"Edit"}</Button>
        <Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={()=>{
          if(window.confirm(`Delete this ${collection.label.toLowerCase()} record? You can use Undo to restore it.`))
            onAction({action:"recordDelete",collectionId:collection.id,recordId});
        }}>Delete</Button>
      </div>
    </div>
    {editing&&<CollectionRecordForm key={recordId+JSON.stringify(row)} collection={collection} spec={spec} records={records} initial={row} pending={pending} submitLabel="Save changes"
      onCancel={()=>setEditing(false)} onSave={(values)=>onAction({action:"recordUpdate",collectionId:collection.id,recordId,values:values as RuntimeInput["values"],actionId:crypto.randomUUID()})}/>}
  </li>;
}

function CollectionRecordForm({collection,spec,records,initial,pending,submitLabel,onSave,onCancel}:{collection:NonNullable<AppSpec["collections"]>[number];spec:AppSpec;records:Records;initial?:Record<string,unknown>;pending:boolean;submitLabel:string;onSave:(values:Record<string,unknown>)=>void;onCancel?:()=>void}){
  const [values,setValues]=useState<Record<string,unknown>>(()=>Object.fromEntries(collection.fields.map(f=>[f.key,initial?.[f.key]??(f.type==="boolean"?false:f.type==="enum"?f.options?.[0]?.value??"":f.multiple?[]:"")])));
  return <form className="mt-3 grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-2" onSubmit={e=>{
    e.preventDefault();
    const normalized=Object.fromEntries(collection.fields.map(f=>[f.key,f.type==="number"?(values[f.key]===""?0:Number(values[f.key])):values[f.key]]));
    onSave(normalized);
  }}>
    {collection.fields.map(field=>{
      const set=(value:unknown)=>setValues(prev=>({...prev,[field.key]:value}));
      if(field.type==="enum")return <label key={field.key} className="text-xs text-muted-foreground">{field.label}
        <select value={String(values[field.key]??"")} onChange={event=>set(event.target.value)} className="mt-1 min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground">
          {field.options?.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>;
      if(field.type==="relation"){
        const target=spec.collections?.find(c=>c.id===field.targetCollection);
        const options=(records.__manifestCollections as Record<string,Array<Record<string,unknown>>>|undefined)?.[field.targetCollection??""]??[];
        const current=field.multiple?(Array.isArray(values[field.key])?values[field.key] as string[]:[]):String(values[field.key]??"");
        return <label key={field.key} className="text-xs text-muted-foreground">{field.label}
          <select multiple={Boolean(field.multiple)} value={current as string|string[]} onChange={e=>set(field.multiple?Array.from(e.currentTarget.selectedOptions,o=>o.value):e.currentTarget.value)} className="mt-1 min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground">
            {!field.multiple&&<option value="">None</option>}
            {options.map(row=><option key={String(row.id)} value={String(row.id)}>{formatCollectionValue(target?.fields.find(f=>f.type==="text"),target?.fields.find(f=>f.type==="text")?row[target.fields.find(f=>f.type==="text")!.key]:row.id,spec,records)}</option>)}
          </select>
        </label>;
      }
      if(field.type==="boolean")return <label key={field.key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(values[field.key])} onChange={e=>set(e.currentTarget.checked)}/>{field.label}</label>;
      return <label key={field.key} className="text-xs text-muted-foreground">{field.label}{field.type==="datetime"&&" (ISO time with offset)"}
        <input required={field.type==="number"} type={field.type==="number"?"number":field.type==="date"?"date":"text"} placeholder={field.type==="datetime"?"2026-11-28T14:00:00-05:00":undefined} step={field.type==="number"?"any":undefined} value={String(values[field.key]??"")} onChange={e=>set(e.currentTarget.value)} className="mt-1 min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"/></label>;
    })}
    <div className="flex gap-2 sm:col-span-2"><Button size="sm" type="submit" disabled={pending}>{pending?"Saving…":submitLabel}</Button>{onCancel&&<Button size="sm" type="button" variant="outline" onClick={onCancel}>Cancel</Button>}</div>
  </form>;
}

function formatCollectionValue(field:NonNullable<AppSpec["collections"]>[number]["fields"][number]|undefined,value:unknown,spec:AppSpec,records:Records):string{
  if(field?.type==="relation"){
    const ids=field.multiple&&Array.isArray(value)?value:value?[value]:[];
    const target=spec.collections?.find(c=>c.id===field.targetCollection);
    const label=target?.fields.find(f=>f.type==="text");
    const rows=(records.__manifestCollections as Record<string,Array<Record<string,unknown>>>|undefined)?.[field.targetCollection??""]??[];
    return ids.map(id=>String(label?rows.find(r=>r.id===id)?.[label.key]??id:id)).join(", ")||"—";
  }
  if(field?.type==="boolean")return value?"Yes":"No";
  if(field?.type==="enum")return field.options?.find(option=>option.value===value)?.label??String(value??"—");
  return value==null||value===""?"—":String(value);
}

function FormBlock({ block, value, pending, label, onSubmit }: { block: Block; value: unknown; pending: boolean; label: React.ReactNode; onSubmit: (v: Record<string, unknown>) => void }) {
  const saved = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const [vals, setVals] = useState<Record<string, string>>(() =>
    Object.fromEntries((block.fields ?? []).map((f) => [f.key, saved[f.key] != null ? String(saved[f.key]) : ""])),
  );
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="px-4 py-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        const out: Record<string, unknown> = {};
        for (const f of block.fields ?? []) {
          const s = vals[f.key] ?? "";
          if (f.type === "number") {
            if (s.trim() === "") { out[f.key] = 0; continue; }
            const n = Number(s);
            if (!Number.isFinite(n)) { setErr(`${f.label} must be a number.`); return; }
            out[f.key] = n;
          } else out[f.key] = s;
        }
        setErr(null);
        onSubmit(out);
      }}
    >
      {label}
      <div className="grid gap-2.5 sm:grid-cols-2">
        {(block.fields ?? []).map((f) => (
          <label key={f.key} className="text-[12.5px] text-muted-foreground">
            {f.label}
            <Input
              type={f.type === "number" ? "number" : "text"} inputMode={f.type === "number" ? "decimal" : undefined} step="any"
              value={vals[f.key] ?? ""} onChange={(e) => setVals((p) => ({ ...p, [f.key]: e.target.value }))}
              className="mt-1 text-foreground" data-testid={`input-${block.id}-${f.key}`}
            />
          </label>
        ))}
      </div>
      {err && <div className="mt-2 text-[12px] text-destructive">{err}</div>}
      <Button type="submit" size="sm" className="mt-3" disabled={pending} data-testid={`button-submit-${block.id}`}>{pending ? "Saving" : "Save entry"}</Button>
    </form>
  );
}
