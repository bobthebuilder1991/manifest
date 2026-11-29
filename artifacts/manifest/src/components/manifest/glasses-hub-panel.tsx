import { useMemo } from "react";
import { Glasses, Mic, Square, Loader2, ArrowUp, Link2, Unlink, Lock, Globe2, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type GlassesHubPanelProps = {
  connected: boolean;
  phase: string;
  heading: string;
  lines: string[];
  choices: Array<{ id: string; label: string }>;
  selected: number;
  consent: boolean;
  onConsent: (value: boolean) => void;
  onChoose: (id: string) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onStart: () => void;
  onStop: () => void;
  text: string;
  onText: (v: string) => void;
  onSubmit: () => void;
  error?: string;
  recordingLimitSeconds?: number;
  svg?: string;
};

const PHASE_COPY: Record<string, string> = {
  idle: "Ready",
  requesting: "Waiting for microphone",
  recording: "Listening",
  transcribing: "Transcribing",
  working: "Working",
};

export function GlassesHubPanel(p: GlassesHubPanelProps) {
  const busy = p.phase === "requesting" || p.phase === "transcribing" || p.phase === "working";
  const recording = p.phase === "recording";
  const src = useMemo(() => (p.svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.svg)}` : undefined), [p.svg]);
  const canSubmit = p.text.trim().length >= 1 && !busy && !recording;
  const status = PHASE_COPY[p.phase] ?? p.phase;

  return (
    <section className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-card-border bg-card shadow-[0_1px_0_hsl(var(--border)),0_20px_50px_-30px_hsl(226_40%_20%/0.35)]" data-testid="panel-glasses-hub">
      <header className="flex flex-wrap items-center gap-3 border-b border-dashed border-border px-4 py-3">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-[#0B1010] text-[#83F6A3]"><Glasses className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold" data-testid="text-hub-heading">{p.heading}</h2>
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.16em] text-muted-foreground" role="status" aria-live="polite" data-testid="status-hub">
            <span className={cn("relative inline-flex h-1.5 w-1.5 rounded-full", p.connected ? "bg-[#83F6A3]" : "bg-muted-foreground/50")}>
              {recording && <span className="pulse-ring absolute inset-0 rounded-full bg-[#83F6A3]" />}
            </span>
            {p.connected ? "Glasses linked" : "Not linked"} / {status}
          </p>
        </div>
        {p.connected ? (
          <Button size="sm" variant="outline" className="gap-2 rounded-full" onClick={p.onDisconnect} disabled={busy || recording} data-testid="button-hub-disconnect"><Unlink className="h-3.5 w-3.5" />Disconnect</Button>
        ) : (
          <Button size="sm" className="gap-2 rounded-full" onClick={p.onConnect} data-testid="button-hub-connect"><Link2 className="h-3.5 w-3.5" />Connect glasses</Button>
        )}
      </header>

      <div className="grid gap-4 p-4 @container md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-3">
          <div className="hud-screen hud-scan relative aspect-[2/1] w-full overflow-hidden rounded-[12px] border border-[#1b3a25]" data-testid="hud-hub">
            {src ? (
              <img src={src} alt={p.lines.join(" ") || p.heading} className="absolute inset-0 h-full w-full select-none" draggable={false} data-testid="img-hub-svg" />
            ) : (
              <div className="hud-text absolute inset-0 p-[4%]">
                {p.lines.length ? p.lines.map((l, i) => <div key={i} data-testid={`text-hub-line-${i}`}>{l}</div>) : <span className="text-[#697C76]">Display idle</span>}
              </div>
            )}
          </div>
          {src && p.lines.length > 0 && (
            <ul className="space-y-0.5 font-mono text-[12px] text-muted-foreground">
              {p.lines.map((l, i) => <li key={i} className="break-words" data-testid={`text-hub-line-${i}`}>{l}</li>)}
            </ul>
          )}
          {p.choices.length > 0 && (
            <div role="listbox" aria-label="Glasses choices" className="flex flex-col gap-1.5">
              {p.choices.map((c, i) => (
                <button key={c.id} type="button" role="option" aria-selected={i === p.selected} onClick={() => p.onChoose(c.id)} disabled={busy || recording}
                  className={cn("hover-elevate flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-50",
                    i === p.selected ? "border-foreground bg-[#0B1010] text-[#83F6A3]" : "border-border bg-background")}
                  data-testid={`button-hub-choice-${c.id}`}>
                  <span className="font-mono text-[10px] opacity-60">{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 break-words">{c.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-3">
          <label htmlFor="input-hub-text" className="block text-sm font-medium">Describe the tool</label>
          <Textarea id="input-hub-text" value={p.text} onChange={e => p.onText(e.target.value)} maxLength={6000} disabled={busy}
            placeholder="A counter for laps that I can tap from the temple, with a reminder at ten."
            className="min-h-[96px] resize-none text-[15px]" data-testid="input-hub-text" />
          <div className="rounded-xl border border-dashed border-border bg-background/60 p-3 text-xs text-muted-foreground">
              <p>Dictation stops automatically after {p.recordingLimitSeconds ?? 120} seconds. On Stop, audio goes through Manifest to OpenAI for transcription; audio is not saved by this device. Review the text before sending.</p>
            <label className="mt-2 flex items-start gap-2 text-foreground">
              <input type="checkbox" checked={p.consent} disabled={busy || recording} onChange={e => p.onConsent(e.target.checked)} data-testid="checkbox-hub-consent" />
              I consent to recording and sending this audio to OpenAI for transcription.
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {recording ? (
              <Button type="button" size="sm" onClick={p.onStop} className="gap-2 rounded-full bg-accent text-accent-foreground hover:bg-accent/90" data-testid="button-hub-stop"><Square className="h-3.5 w-3.5" />Stop and transcribe</Button>
            ) : (
              <Button type="button" size="sm" variant="outline" onClick={p.onStart} disabled={!p.consent || busy} className="gap-2 rounded-full" data-testid="button-hub-start">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}{busy ? status : "Start listening"}
              </Button>
            )}
            <Button type="button" onClick={p.onSubmit} disabled={!canSubmit} className="ml-auto gap-2 rounded-full px-4" data-testid="button-hub-submit">
              {p.phase === "working" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}Review request
            </Button>
          </div>
          <dl className="grid gap-2 text-[12px] sm:grid-cols-2">
            <div className="rounded-lg border border-border p-2.5"><dt className="flex items-center gap-1.5 font-medium"><Lock className="h-3.5 w-3.5" />Private save</dt><dd className="mt-1 text-muted-foreground">Builds stay in your workshop. Only you can review and use them.</dd></div>
            <div className="rounded-lg border border-border p-2.5"><dt className="flex items-center gap-1.5 font-medium"><Globe2 className="h-3.5 w-3.5" />Public submission</dt><dd className="mt-1 text-muted-foreground">Separate, explicit step. Nothing is published from this panel.</dd></div>
          </dl>
          <p className="flex items-start gap-1.5 text-[12px] text-muted-foreground"><Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0" />After linking, use the glasses Menu and touch controls. No phone taps are needed for supported Hub and app actions.</p>
        </div>
      </div>
      {p.error && <div role="alert" className="border-t border-border bg-destructive/5 px-4 py-2.5 text-[13px] text-destructive" data-testid="text-hub-error">{p.error}</div>}
    </section>
  );
}
