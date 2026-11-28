import type { DictationInput } from "@workspace/api-client-react";

/** Official Even PCM format: 16 kHz, signed 16-bit little-endian, mono. */
export const MAX_AUDIO_MS = 120_000;
export const MAX_PCM_BYTES = 16_000 * 2 * MAX_AUDIO_MS / 1000;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const CONSENT_VERSION = "transcription-v1" satisfies DictationInput["consent"];
export type AudioSource = DictationInput["source"];

export class PcmRecording {
  private frames: Uint8Array[] = [];
  private bytes = 0;
  private energy = 0;
  add(frame: unknown) {
    if (!(frame instanceof Uint8Array) || !frame.length || frame.length % 2 || frame.length > 65_536)
      throw new Error("Invalid SDK audio frame. Recording discarded; try again or type instead.");
    if (this.bytes + frame.length > MAX_PCM_BYTES || this.frames.length >= 12_000)
      throw new Error("SDK recording exceeded the audio limit. Recording discarded; try a shorter dictation.");
    const copy = frame.slice();
    const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
    for (let i = 0; i < copy.length; i += 2) this.energy += view.getInt16(i, true) ** 2;
    this.frames.push(copy);
    this.bytes += copy.length;
  }
  clear() { this.frames = []; this.bytes = 0; this.energy = 0; }
  wav(): Blob {
    if (this.bytes < 3200 || Math.sqrt(this.energy / (this.bytes / 2)) < 30)
      throw new Error("No audible speech was captured. Check microphone permission and try again, or type instead.");
    const wav = new Uint8Array(44 + this.bytes);
    const view = new DataView(wav.buffer);
    const text = (offset: number, s: string) => [...s].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
    text(0, "RIFF"); view.setUint32(4, 36 + this.bytes, true); text(8, "WAVE");
    text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); view.setUint32(24, 16000, true); view.setUint32(28, 32000, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    text(36, "data"); view.setUint32(40, this.bytes, true);
    let offset = 44;
    for (const frame of this.frames) { wav.set(frame, offset); offset += frame.length; }
    return new Blob([wav], { type: "audio/wav" });
  }
}

/** Invalidates pending permission, SDK and fetch continuations on cancel/unmount. */
export class DictationRun {
  private generation = 0;
  begin(consent: boolean) {
    if (!consent) throw new Error("Consent is required before recording.");
    return ++this.generation;
  }
  cancel() { this.generation++; }
  isCurrent(id: number) { return id === this.generation; }
}
