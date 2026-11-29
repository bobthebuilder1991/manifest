import { spawn } from "node:child_process";
import { toFile } from "openai";

export class AudioInputError extends Error {
  constructor(public status: number, message: string, public reason = "audio_rejected") { super(message); }
}
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_PCM_BYTES = 120 * 16000 * 2;
export function validateDictationFields(body: Record<string, unknown>) {
  if (body.consent !== "transcription-v1")
    throw new AudioInputError(400, "Explicit transcription consent is required for this recording.");
  if (!["browser", "even-glasses", "even-phone"].includes(String(body.source)))
    throw new AudioInputError(400, "Choose a supported microphone source.");
}
export function pcmWav(pcm: Buffer) {
  if (pcm.length < 3200 || pcm.length % 2 || pcm.length > MAX_PCM_BYTES)
    throw new AudioInputError(400, "Audio must be between 0.1 and 120 seconds.");
  let energy = 0;
  for (let i = 0; i < pcm.length; i += 2) energy += pcm.readInt16LE(i) ** 2;
  if (Math.sqrt(energy / (pcm.length / 2)) < 30)
    throw new AudioInputError(400, "No audible speech was captured. Check microphone permission and retry.");
  const header = Buffer.alloc(44);
  header.write("RIFF"); header.writeUInt32LE(36 + pcm.length, 4); header.write("WAVE", 8);
  header.write("fmt ", 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22); header.writeUInt32LE(16000, 24); header.writeUInt32LE(32000, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write("data", 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
export function convertDictation(input: Buffer, signal?: AbortSignal): Promise<Buffer> {
  if (!input.length || input.length > MAX_UPLOAD_BYTES)
    return Promise.reject(new AudioInputError(413, "Audio is required and must not exceed 10 MiB."));
  return new Promise((resolve, reject) => {
    // Decode at most 121 seconds; reject >120 rather than silently transcribing a prefix.
    const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-protocol_whitelist", "pipe", "-i", "pipe:0",
      "-t", "121", "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1"], { stdio: ["pipe", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const finish = (error?: Error, wav?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer); signal?.removeEventListener("abort", aborted);
      chunks.length = 0;
      if (error) { child.kill("SIGKILL"); reject(error); }
      else resolve(wav!);
    };
    const aborted = () => finish(new AudioInputError(499, "Dictation was cancelled."));
    const timer = setTimeout(() => finish(new AudioInputError(408, "Audio conversion timed out. Try a shorter recording.")), 20_000);
    signal?.addEventListener("abort", aborted, { once: true });
    child.stdout.on("data", (chunk: Buffer) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_PCM_BYTES) finish(new AudioInputError(413, "Audio exceeds 120 seconds. Try a shorter recording."));
      else chunks.push(chunk);
    });
    child.stderr.resume(); child.stdin.on("error", () => {});
    child.on("error", (error: NodeJS.ErrnoException) => finish(new AudioInputError(503,
      "Audio conversion is unavailable. Use typed input while the owner republishes with the audio converter.",
      ["ENOENT","EACCES","ENOEXEC"].includes(error.code ?? "") ? `converter_${error.code}` : "converter_start_failed")));
    child.on("close", code => {
      if (settled) return;
      if (code !== 0) { finish(new AudioInputError(400, "Could not decode the audio. Try recording again.")); return; }
      try { finish(undefined, pcmWav(Buffer.concat(chunks))); } catch (e) { finish(e as Error); }
    });
    if (signal?.aborted) aborted();
    else child.stdin.end(input);
  });
}

type Provider = (wav: Buffer, signal?: AbortSignal) => Promise<{ text: string }>;
export async function transcribeDictation(
  input: Buffer, fields: Record<string, unknown>, provider: Provider, signal?: AbortSignal,
  beforeProvider?: () => Promise<void>,
) {
  validateDictationFields(fields);
  const wav = await convertDictation(input, signal);
  if (signal?.aborted) throw new AudioInputError(499, "Dictation was cancelled.");
  await beforeProvider?.();
  let result: { text: string };
  try { result = await provider(wav, signal); }
  catch {
    // Never propagate provider payloads (which may contain sensitive input) to logs.
    throw new AudioInputError(502, "Transcription is unavailable. Retry or use typed input.");
  }
  const text = result.text?.trim();
  if (!text) throw new AudioInputError(422, "No words were heard. Try again or type instead.");
  if (text.length > 6000) throw new AudioInputError(422, "Transcript exceeds 6000 characters. Try a shorter dictation.");
  return { text };
}

export async function transcriptionFile(wav: Buffer) {
  return toFile(wav, "dictation.wav", { type: "audio/wav" });
}
