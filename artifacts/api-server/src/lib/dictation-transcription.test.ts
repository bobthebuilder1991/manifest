import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { convertDictation, pcmWav, transcribeDictation, transcriptionFile, validateDictationFields } from "./dictation-transcription";
import { openaiClient } from "./manifest-service";

const fields = { consent: "transcription-v1", source: "even-glasses" };
function fixture(seconds = 1) {
  const pcm = Buffer.alloc(seconds * 32000);
  for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(Math.round(Math.sin(i / 2 * 440 * 2 * Math.PI / 16000) * 4000), i);
  return pcmWav(pcm);
}
test("consent and source validated before decode/provider; mocked provider never sees invalid requests", async () => {
  let called = false;
  const provider = async () => { called = true; return { text: "fixture transcript" }; };
  assert.throws(() => validateDictationFields({}), /consent/);
  assert.throws(() => validateDictationFields({ ...fields, source: "unknown" }), /source/);
  await assert.rejects(transcribeDictation(fixture(), { ...fields, consent: "false" }, provider), /consent/);
  assert.equal(called, false);
});
test("real ffmpeg decodes framed SDK WAV; mocked provider receives bounded canonical PCM WAV", async () => {
  const input = fixture();
  const result = await transcribeDictation(input, fields, async wav => {
    assert.equal(wav.readUInt32LE(24), 16000);
    assert.equal(wav.readUInt16LE(22), 1); assert.equal(wav.readUInt16LE(34), 16);
    assert.equal(wav.readUInt32LE(40), 32000);
    assert.deepEqual(wav.subarray(44), input.subarray(44));
    return { text: "  Editable fixture transcript  " };
  });
  assert.deepEqual(result, { text: "Editable fixture transcript" });
});
test("invalid, silent, too short, oversized, over-duration audio rejected without provider", async () => {
  await assert.rejects(convertDictation(Buffer.from("not an audio file")), /decode/);
  await assert.rejects(convertDictation(Buffer.alloc(10 * 1024 * 1024 + 1)), /10 MiB/);
  assert.throws(() => pcmWav(Buffer.alloc(32000)), /No audible/);
  assert.throws(() => pcmWav(Buffer.alloc(20)), /between/);
  // Valid 121s WAV created without weakening the production duration validator.
  const long = Buffer.concat([fixture(120), Buffer.alloc(32000)]);
  long.writeUInt32LE(long.length - 8, 4); long.writeUInt32LE(long.length - 44, 40);
  await assert.rejects(convertDictation(long), /120 seconds/);
});
test("provider failure, empty and oversized transcript return safe recoverable errors", async () => {
  for (const [provider, expected] of [
    [async () => { throw new Error("sensitive provider payload"); }, /Transcription is unavailable/],
    [async () => ({ text: "" }), /No words/],
    [async () => ({ text: "a".repeat(6001) }), /6000/],
  ] as const) {
    await assert.rejects(transcribeDictation(fixture(), fields, provider), expected);
  }
});
test("cancellation aborts conversion before contacting provider", async () => {
  const controller = new AbortController(); controller.abort();
  let called = false;
  await assert.rejects(transcribeDictation(fixture(), fields, async () => {
    called = true; return { text: "must not arrive" };
  }, controller.signal), /cancelled/);
  assert.equal(called, false);
});
test("LIVE provider: public JFK speech fixture is genuinely transcribed (not mocked)", {
  skip: process.env.RUN_LIVE_AUDIO_TEST !== "1" ? "Set RUN_LIVE_AUDIO_TEST=1 and AUDIO_FIXTURE_PATH to a public speech file" : false,
}, async () => {
  assert.ok(process.env.AUDIO_FIXTURE_PATH, "AUDIO_FIXTURE_PATH required");
  const input = await readFile(process.env.AUDIO_FIXTURE_PATH);
  const result = await transcribeDictation(input, fields, async (wav, signal) => openaiClient().audio.transcriptions.create({
    model: "gpt-4o-mini-transcribe", file: await transcriptionFile(wav), response_format: "json",
  }, { signal, maxRetries: 0 }));
  assert.match(result.text, /ask not/i);
  assert.match(result.text, /country/i);
});
