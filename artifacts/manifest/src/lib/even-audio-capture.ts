import { PcmRecording, MAX_AUDIO_MS } from "./dictation-audio.ts";

// Structural seam for deterministic SDK-event fixtures. The real binding is
// checked against the installed official SDK in even-bridge.ts.
export type AudioBridge = {
  audioControl: (open: boolean, source?: "glasses" | "phone") => Promise<boolean>;
  onEvenHubEvent: (listener: (event: { audioEvent?: { source: string; audioPcm: Uint8Array } }) => void) => () => void;
};

export function deadline<T>(promise: Promise<T>, message: string, ms = 6000): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([promise, new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  })]).finally(() => clearTimeout(timer));
}

// Do not overlap a new capture with a timed-out host open/close command.
let leased = false;
export function createEvenAudioCapture(
  load: () => Promise<{ bridge: AudioBridge; prepare: () => Promise<void> }>,
  source: "glasses" | "phone",
  onError: (error: Error) => void,
  onLimit: () => void,
) {
  const pcm = new PcmRecording();
  let bridge: AudioBridge | undefined;
  let unsubscribe: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancelled = false;
  let accepting = false;
  let ownsLease = false;
  let opening: Promise<boolean> | undefined;
  let closing: Promise<void> | undefined;
  function detach() {
    accepting = false;
    clearTimeout(timer);
    unsubscribe?.(); unsubscribe = undefined;
  }
  function close() {
    detach();
    if (!bridge || !ownsLease) return Promise.resolve();
    if (!closing) {
      const host = bridge;
      // A late successful open must also be closed after cancellation.
      closing = (async () => {
        try {
          if (opening) {
            await opening.catch(() => false);
            if (!await host.audioControl(false)) throw new Error("Even microphone stop was rejected. Close the Even app to ensure capture stops, then retry.");
          }
        } finally { ownsLease = false; leased = false; }
      })();
    }
    return deadline(closing, "Even microphone did not confirm stop. Close the Even app before retrying.");
  }
  async function cancel() {
    cancelled = true; pcm.clear();
    await close();
  }
  return {
    async start(consent: boolean) {
      if (!consent) throw new Error("Consent is required before opening the Even microphone.");
      if (leased) throw new Error("An Even microphone command is still pending. Close the Even app if it does not respond, or use typed input.");
      leased = true; ownsLease = true;
      try {
        const loaded = await deadline(load(), "No Even bridge detected. Open Manifest in the official Even app or simulator, or use Browser microphone.");
        bridge = loaded.bridge;
        if (cancelled) { leased = false; ownsLease = false; return; }
        if (source === "glasses") await deadline(loaded.prepare(), "Even startup page timed out. Reopen the Even app and try again.");
        if (cancelled) return;
        unsubscribe = bridge.onEvenHubEvent(event => {
          if (!accepting || event.audioEvent?.source !== source) return;
          try { pcm.add(event.audioEvent.audioPcm); }
          catch (e) {
            const error = e instanceof Error ? e : new Error("Invalid SDK audio.");
            void cancel().then(() => onError(error), stopError => onError(stopError));
          }
        });
        accepting = true;
        opening = bridge.audioControl(true, source);
        const ok = await deadline(opening, "Even microphone start timed out. Check host permission and retry.");
        if (cancelled) return;
        if (!ok) throw new Error(`Even microphone start was rejected. Enable ${source === "glasses" ? "g2-microphone" : "phone-microphone"} permission in the host app and retry, or type instead.`);
        timer = setTimeout(onLimit, MAX_AUDIO_MS);
      } catch (e) {
        if (!bridge) { ownsLease = false; leased = false; }
        try { await cancel(); } catch (cleanupError) {
          throw new Error(`${e instanceof Error ? e.message : "Even microphone could not start."} ${cleanupError instanceof Error ? cleanupError.message : "Close the Even app to ensure capture stops."}`);
        }
        throw e;
      }
    },
    async stop() {
      await close();
      if (cancelled) return null;
      try { return pcm.wav(); } finally { pcm.clear(); }
    },
    cancel,
  };
}
