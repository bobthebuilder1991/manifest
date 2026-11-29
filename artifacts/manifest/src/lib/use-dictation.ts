import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { apiUrl } from "./api";
import { CONSENT_VERSION, DictationRun, MAX_AUDIO_MS, MAX_UPLOAD_BYTES, type AudioSource } from "./dictation-audio";
import { createEvenAudioCapture } from "./even-audio-capture";
import { recordingMime } from "./microphone-options";

export function useDictation(value: string, onChange: (value: string) => void) {
  const [phase, setPhase] = useState<"idle" | "requesting" | "recording" | "transcribing">("idle");
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const run = useRef(new DictationRun());
  const recorder = useRef<MediaRecorder | null>(null);
  const sdk = useRef<ReturnType<typeof createEvenAudioCapture> | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const abort = useRef<AbortController | null>(null);
  const current = useRef({ value, onChange });
  current.current = { value, onChange };
  const mounted = useRef(true);
  const [location] = useLocation();
  const busy = useRef(false);

  function release() {
    clearInterval(tick.current);
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
  }
  function cancel() {
    run.current.cancel();
    busy.current = false;
    abort.current?.abort(); abort.current = null;
    const rec = recorder.current;
    recorder.current = null;
    if (rec) {
      rec.ondataavailable = null; rec.onstop = null; rec.onerror = null;
      if (rec.state !== "inactive") rec.stop();
    }
    release();
    const capture = sdk.current; sdk.current = null;
    if (capture) void capture.cancel().catch(e => {
      if (mounted.current) setError(e instanceof Error ? e.message : "Close the Even app to stop its microphone.");
    });
    if (mounted.current) setPhase("idle");
  }
  useEffect(() => {
    mounted.current = true;
    const hidden = () => { if (document.hidden) cancel(); };
    const leaving = () => cancel();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", leaving);
    window.addEventListener("beforeunload", leaving);
    return () => {
      mounted.current = false; cancel();
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", leaving);
      window.removeEventListener("beforeunload", leaving);
    };
  }, [location]);

  function fail(id: number, e: unknown) {
    if (!run.current.isCurrent(id)) return;
    cancel();
    if (mounted.current) setError(e instanceof Error ? e.message : "Recording failed. Retry or type instead.");
  }
  async function transcribe(blob: Blob, source: AudioSource, id: number) {
    if (!run.current.isCurrent(id)) return;
    release();
    recorder.current = null; sdk.current = null;
    if (blob.size > MAX_UPLOAD_BYTES || blob.size < 800) {
      fail(id, new Error("Recording was too short or exceeded 10 MiB. Try a shorter dictation.")); return;
    }
    setPhase("transcribing");
    const controller = new AbortController(); abort.current = controller;
    const timeout = setTimeout(() => controller.abort(), 120_000);
    try {
      const fd = new FormData();
      const ext = blob.type.includes("wav") ? "wav" : blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
      fd.append("consent", CONSENT_VERSION); fd.append("source", source);
      fd.append("audio", blob, `dictation.${ext}`);
      const res = await fetch(apiUrl("/manifest/transcribe"), {
        method: "POST", body: fd, credentials: "include", signal: controller.signal,
      });
      const data = await res.json().catch(() => ({})) as { text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || `Transcription failed (HTTP ${res.status}).`);
      const text = data.text?.trim();
      if (!text) throw new Error("No words were heard. Try again or type instead.");
      if (!run.current.isCurrent(id)) return;
      const existing = current.current.value.trim();
      const combined = existing ? `${existing} ${text}` : text;
      if (combined.length > 6000) throw new Error("Transcript would exceed 6000 characters. Shorten your text and record again.");
      current.current.onChange(combined); // Editable text only: never submit/build here.
      busy.current = false;
      setPhase("idle");
    } catch (e) {
      fail(id, controller.signal.aborted ? new Error("Transcription timed out. Retry or type instead.") : e);
    } finally { clearTimeout(timeout); if (abort.current === controller) abort.current = null; }
  }
  async function start(source: AudioSource, consent: boolean) {
    if (busy.current) return;
    if (!consent) { setError("Consent is required before recording."); return; }
    const id = run.current.begin(consent);
    busy.current = true;
    setError(null); setElapsed(0); setPhase("requesting");
    try {
      if (source !== "browser") {
        const capture = createEvenAudioCapture(async () => {
          const { loadEvenAudioBridge } = await import("./even-bridge");
          return loadEvenAudioBridge();
        }, source === "even-phone" ? "phone" : "glasses", e => fail(id, e), () => { void stop(); });
        sdk.current = capture;
        await capture.start(consent);
      } else {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined")
          throw new Error("This browser cannot record audio. Use typed input or the official Even app.");
        const media = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!run.current.isCurrent(id)) { media.getTracks().forEach(track => track.stop()); return; }
        stream.current = media;
        const mimeType = recordingMime(mime => MediaRecorder.isTypeSupported(mime));
        const rec = new MediaRecorder(media, mimeType ? {mimeType} : undefined);
        recorder.current = rec;
        let chunks: Blob[] = [];
        let bytes = 0;
        rec.ondataavailable = event => {
          if (!run.current.isCurrent(id) || !event.data.size) return;
          bytes += event.data.size;
          if (bytes > MAX_UPLOAD_BYTES) { chunks = []; fail(id, new Error("Recording exceeded 10 MiB. Try a shorter dictation.")); }
          else chunks.push(event.data);
        };
        rec.onerror = () => { chunks = []; fail(id, new Error("Browser microphone failed. Check permission and retry, or type instead.")); };
        rec.onstop = () => {
          const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
          chunks = [];
          void transcribe(blob, source, id);
        };
        rec.start(250);
      }
      if (!run.current.isCurrent(id)) return;
      const started = Date.now();
      tick.current = setInterval(() => {
        setElapsed(Date.now() - started);
        if (Date.now() - started >= MAX_AUDIO_MS) void stop();
      }, 250);
      setPhase("recording");
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      fail(id, name === "NotAllowedError" || name === "SecurityError"
        ? new Error("Microphone access was blocked. Allow microphone permission in site settings, or type instead.") : e);
    }
  }
  async function stop() {
    clearInterval(tick.current);
    if (sdk.current) {
      const capture = sdk.current;
      // Keep it reachable by cancel while waiting for host stop.
      const id = run.current.begin(true);
      setPhase("requesting");
      try {
        const blob = await capture.stop();
        if (blob && run.current.isCurrent(id)) await transcribe(blob, activeSource.current, id);
      } catch (e) { fail(id, e); }
    } else if (recorder.current?.state === "recording") {
      setPhase("transcribing"); recorder.current.stop(); release();
    }
  }
  const activeSource = useRef<AudioSource>("browser");
  return {
    phase, error, elapsed, cancel, stop,
    start: (source: AudioSource, consent: boolean) => {
      activeSource.current = source; return start(source, consent);
    },
  };
}
