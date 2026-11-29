import { useEffect, useState } from "react";
import { Mic, Square, ArrowUp, Loader2, Keyboard } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDictation } from "@/lib/use-dictation";
import type { AudioSource } from "@/lib/dictation-audio";
import { microphoneOptions } from "@/lib/microphone-options";

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  pending?: boolean;
  submissionDisabled?: boolean;
  pendingLabel?: string;
  submitLabel?: string;
  placeholder?: string;
  voiceEnabled?: boolean;
  voiceDisabledHint?: string;
  minLength?: number;
  className?: string;
  compact?: boolean;
  testId?: string;
  label?: string;
  beforeRecording?:(source:AudioSource)=>void;
};

export function VoicePrompt({
  value, onChange, onSubmit, pending, submissionDisabled, pendingLabel = "Working", submitLabel = "Build it",
  placeholder, voiceEnabled = true, voiceDisabledHint, minLength = 3, className, compact, testId = "prompt",
  label = "Describe what you want your app to do",
  beforeRecording,
}: Props) {
  const capabilities = () => microphoneOptions(typeof window === "undefined" ? {} : window);
  const [available, setAvailable] = useState(capabilities);
  const [source, setSource] = useState<AudioSource | "typed">(()=>capabilities().defaultSource);
  const [consent, setConsent] = useState(false);
  const { phase, error, elapsed, start, stop, cancel } = useDictation(value, onChange);
  useEffect(()=>{
    const detect=()=>setAvailable(capabilities());
    window.addEventListener("flutterInAppWebViewPlatformReady",detect);
    window.addEventListener("focus",detect);
    return()=>{window.removeEventListener("flutterInAppWebViewPlatformReady",detect);window.removeEventListener("focus",detect);};
  },[]);

  const busy = phase !== "idle";
  const canSubmit = value.trim().length >= minLength && !pending && !busy && !submissionDisabled;
  const secs = Math.floor(elapsed / 1000);
  const inputId = `input-${testId}`;
  const keyboardHintId = `hint-${testId}-keyboard`;

  return (
    <div className={cn("min-w-0 max-w-full rounded-2xl border border-card-border bg-card shadow-[0_1px_0_hsl(var(--border)),0_20px_50px_-30px_hsl(226_40%_20%/0.35)]", className)}>
      <label htmlFor={inputId} className="block px-5 pt-4 text-sm font-medium text-foreground">
        {label}
      </label>
      <Textarea
        id={inputId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && canSubmit) {
            e.preventDefault();
            onSubmit();
          }
        }}
        placeholder={placeholder ?? "Describe the tool you want to wear. Who is it for, what should it count, remind, or track?"}
        aria-describedby={keyboardHintId}
        className={cn("resize-none border-0 bg-transparent px-5 pt-2 text-[15.5px] leading-relaxed shadow-none focus-visible:ring-0", compact ? "min-h-[84px]" : "min-h-[128px]")}
        maxLength={6000}
        disabled={pending}
        data-testid={`input-${testId}`}
      />
      <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-border px-3 py-2.5">
        <label className="flex max-w-full min-w-0 flex-wrap items-center gap-2 text-xs">Input source
          <select aria-label="Input source" value={source} disabled={busy || pending} className="max-w-full min-w-0 rounded border bg-background p-1.5"
            data-testid={`select-${testId}-source`}
            onChange={e => { setSource(e.target.value as typeof source); setConsent(false); }}>
            <option value="typed">Typed input</option>
            <option value="browser" disabled={!available.browser}>This device microphone{!available.browser?" · unavailable":""}</option>
            <option value="even-glasses" disabled={!available.host}>G2 glasses microphone{!available.host?" · open in Even app":""}</option>
            <option value="even-phone" disabled={!available.host}>Phone microphone via Even app{!available.host?" · open in Even app":""}</option>
          </select>
        </label>
        {source !== "typed" && <div className="w-full space-y-2 px-2 text-xs text-muted-foreground">
          <p>Up to 2 minutes; automatically stops and transcribes at the limit. On Stop, audio is sent through Manifest to OpenAI for transcription. Review and edit the text before sending. Manifest does not save audio; provider retention policies apply. Cancel discards local audio; it cannot recall audio already sent.</p>
          {source.startsWith("even-") && <p>Even host transport detected, not microphone availability. The host must grant {source === "even-glasses" ? "glasses microphone permission; recording temporarily replaces the HUD." : "phone microphone permission."} Physical G2 capture remains unverified. Recording starts only after you consent and press Start.</p>}
          <label className="flex items-start gap-2 text-foreground">
            <input type="checkbox" checked={consent} disabled={busy || pending || !voiceEnabled}
              data-testid={`checkbox-${testId}-consent`}
              onChange={e => setConsent(e.target.checked)} />
            I consent to recording and sending this audio to OpenAI for transcription.
          </label>
        </div>}
        {phase === "recording" ? (
          <Button type="button" onClick={stop} size="sm" className="gap-2 rounded-full bg-accent text-accent-foreground hover:bg-accent/90" data-testid={`button-${testId}-stop`}>
            <span className="relative flex h-2.5 w-2.5">
              <span className="pulse-ring absolute inset-0 rounded-full bg-accent-foreground" />
              <span className="relative h-2.5 w-2.5 rounded-full bg-accent-foreground" />
            </span>
            Stop and transcribe · {String(Math.floor(secs / 60)).padStart(1, "0")}:{String(secs % 60).padStart(2, "0")}
            <Square className="h-3.5 w-3.5" />
          </Button>
        ) : source !== "typed" && (
          <Button
            type="button" variant="outline" size="sm"
            onClick={() => { beforeRecording?.(source); void start(source, consent); setConsent(false); }}
            disabled={!voiceEnabled || !consent || busy || pending}
            className="gap-2 rounded-full"
            title={!voiceEnabled ? voiceDisabledHint : "Record a dictation, then review the text before building"}
            data-testid={`button-${testId}-record`}
          >
            {phase === "requesting" || phase === "transcribing" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
            {phase === "requesting" ? "Waiting for microphone" : phase === "transcribing" ? "Transcribing" : "Start recording"}
          </Button>
        )}
        {busy && <Button type="button" variant="outline" size="sm" onClick={cancel} data-testid={`button-${testId}-cancel`}>Cancel dictation</Button>}
        <span role="status" aria-live="polite" className="text-xs text-muted-foreground">
          {phase === "recording" ? "Microphone recording" : phase === "requesting" ? "Microphone command pending" : phase === "transcribing" ? "Audio sent for transcription. Text will remain editable." : ""}
        </span>
        <span id={keyboardHintId} className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Keyboard className="h-3.5 w-3.5" />
          Type your idea · Enter to send · Shift+Enter for a new line
        </span>
        {!voiceEnabled && voiceDisabledHint && <span className="text-xs text-muted-foreground">{voiceDisabledHint}</span>}
        <div className="ml-auto flex items-center gap-2">
          <span className="font-mono text-[11px] text-muted-foreground">{value.length}/6000</span>
          <Button type="button" onClick={onSubmit} disabled={!canSubmit} className="gap-2 rounded-full px-4" data-testid={`button-${testId}-submit`}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
            {pending ? pendingLabel : submitLabel}
          </Button>
        </div>
      </div>
      {error && (
        <div className="border-t border-border bg-destructive/5 px-5 py-2.5 text-[13px] text-destructive" role="alert" data-testid={`text-${testId}-voice-error`}>
          {error}
        </div>
      )}
    </div>
  );
}
