import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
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
for(const format of [
  {name:"Android/Desktop Chrome WebM Opus",args:["-c:a","libopus","-f","webm"]},
  {name:"Firefox Ogg Opus",args:["-c:a","libopus","-f","ogg"]},
  {name:"Safari fragmented MP4 AAC",args:["-c:a","aac","-movflags","frag_keyframe+empty_moov","-f","mp4"]},
]){
  test(`${format.name}: real encoded bytes decode through production converter; provider is a fixture`,async()=>{
    const encoded=spawnSync("ffmpeg",["-hide_banner","-loglevel","error","-f","lavfi","-i","sine=frequency=440:duration=1",
      "-ar","48000",...format.args,"pipe:1"],{maxBuffer:1024*1024});
    assert.equal(encoded.status,0);
    let calls=0;
    const result=await transcribeDictation(encoded.stdout,{...fields,source:"browser"},async wav=>{
      calls++;assert.equal(wav.readUInt32LE(24),16000);assert.equal(wav.readUInt16LE(22),1);
      assert.equal(wav.readUInt16LE(34),16);assert.ok(wav.length>30000&&wav.length<36000);
      return {text:"Codec fixture, not speech recognition"};
    });
    assert.equal(calls,1);assert.match(result.text,/Codec fixture/);
  });
}
test("missing executable reports safe ENOENT diagnostic without input and restores environment",async()=>{
  const path=process.env.PATH;process.env.PATH="/nonexistent-manifest-test";
  try{
    await assert.rejects(convertDictation(fixture()),(error:any)=>error.status===503&&error.reason==="converter_ENOENT");
  }finally{process.env.PATH=path;}
});
test("usage reservation follows successful conversion; rejected quota never calls provider",async()=>{
  let reserved=0,called=0;
  const provider=async()=>{called++;return {text:"fixture"};};
  await assert.rejects(transcribeDictation(Buffer.from("invalid"),fields,provider,undefined,async()=>{reserved++;}));
  assert.equal(reserved,0);
  await assert.rejects(transcribeDictation(fixture(),fields,provider,undefined,async()=>{reserved++;throw new Error("quota denied");}),/quota denied/);
  assert.equal(reserved,1);assert.equal(called,0);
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
