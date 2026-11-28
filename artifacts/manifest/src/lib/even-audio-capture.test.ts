import { test } from "node:test";
import assert from "node:assert/strict";
import { DictationRun, PcmRecording, MAX_PCM_BYTES } from "./dictation-audio.ts";
import { createEvenAudioCapture, deadline, type AudioBridge } from "./even-audio-capture.ts";

function frame(bytes = 6400) {
  const pcm = new Uint8Array(bytes);
  const view = new DataView(pcm.buffer);
  for (let i = 0; i < bytes; i += 2) view.setInt16(i, i % 4 ? -1000 : 1000, true);
  return pcm;
}
function fixture(options: { open?: Promise<boolean>; rejectStart?: boolean; rejectStop?: boolean; rejectPage?: boolean } = {}) {
  let listener: Parameters<AudioBridge["onEvenHubEvent"]>[0] | undefined;
  const calls: unknown[] = [];
  const bridge: AudioBridge = {
    async audioControl(open, source) {
      calls.push([open, source]);
      return open ? options.open ?? !options.rejectStart : !options.rejectStop;
    },
    onEvenHubEvent(cb) { calls.push("subscribe"); listener = cb; return () => { calls.push("unsubscribe"); listener = undefined; }; },
  };
  const errors: Error[] = [];
  let loads = 0;
  const load = async () => {
    loads++;
    return { bridge, prepare: async () => { calls.push("prepare"); if (options.rejectPage) throw new Error("startup rejected"); } };
  };
  const capture = createEvenAudioCapture(load, "glasses", error => errors.push(error), () => {});
  return { capture, load, bridge, calls, errors, loads: () => loads,
    emit: (audioPcm: Uint8Array, source = "glasses") => listener?.({ audioEvent: { audioPcm, source } }) };
}
test("consent gates all SDK loading, subscription and microphone commands", async () => {
  const f = fixture();
  await assert.rejects(f.capture.start(false), /Consent/);
  assert.equal(f.loads(), 0); assert.deepEqual(f.calls, []);
  const run = new DictationRun();
  assert.throws(() => run.begin(false), /Consent/);
  const id = run.begin(true); assert.equal(run.isCurrent(id), true);
  run.cancel(); assert.equal(run.isCurrent(id), false);
});
test("PCM fixture produces exact WAV header, signed LE samples and owned frame copies", async () => {
  const recording = new PcmRecording();
  const pcm = frame(); recording.add(pcm); pcm.fill(0);
  const bytes = Buffer.from(await recording.wav().arrayBuffer());
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8);
  assert.equal(bytes.toString("ascii", 8, 12), "WAVE");
  assert.equal(bytes.readUInt16LE(20), 1); assert.equal(bytes.readUInt16LE(22), 1);
  assert.equal(bytes.readUInt32LE(24), 16000); assert.equal(bytes.readUInt32LE(28), 32000);
  assert.equal(bytes.readUInt16LE(32), 2); assert.equal(bytes.readUInt16LE(34), 16);
  assert.equal(bytes.readUInt32LE(40), 6400);
  assert.equal(bytes.readInt16LE(44), 1000); assert.equal(bytes.readInt16LE(46), -1000);
  recording.clear(); assert.throws(() => recording.wav(), /No audible/);
});
test("silence, invalid, empty, odd, oversized frames and total duration are rejected", () => {
  for (const bad of [undefined, [], new Uint8Array(), new Uint8Array(3), new Uint8Array(65538)])
    assert.throws(() => new PcmRecording().add(bad), /Invalid/);
  const silent = new PcmRecording(); silent.add(new Uint8Array(6400));
  assert.throws(() => silent.wav(), /No audible/);
  const full = new PcmRecording();
  for (let bytes = 0; bytes < MAX_PCM_BYTES; bytes += 32000) full.add(frame(32000));
  assert.throws(() => full.add(frame()), /limit/);
});
test("glasses startup precedes open; filters source; stop closes and unsubscribes", async () => {
  const f = fixture(); await f.capture.start(true);
  assert.deepEqual(f.calls.slice(0, 3), ["prepare", "subscribe", [true, "glasses"]]);
  f.emit(frame(), "phone"); f.emit(frame());
  const blob = await f.capture.stop(); assert.equal(blob?.size, 6444);
  assert.deepEqual(f.calls.slice(-2), ["unsubscribe", [false, undefined]]);
  f.emit(frame()); await f.capture.cancel();
});
test("phone source explicitly selected without creating glasses startup page", async () => {
  const f = fixture();
  const capture = createEvenAudioCapture(f.load, "phone", () => {}, () => {});
  await capture.start(true);
  assert.deepEqual(f.calls, ["subscribe", [true, "phone"]]);
  await capture.cancel();
});
test("start rejection and startup errors close capture and allow fresh retry", async () => {
  for (const options of [{ rejectStart: true }, { rejectPage: true }]) {
    const f = fixture(options);
    await assert.rejects(f.capture.start(true), /rejected/);
    assert.equal(f.calls.some(call => Array.isArray(call) && call[0] === false), !options.rejectPage);
  }
  const retry = fixture(); await retry.capture.start(true); await retry.capture.cancel();
});
test("cancel during a pending open closes late success and returns no partial audio", async () => {
  let resolve!: (ok: boolean) => void;
  const f = fixture({ open: new Promise<boolean>(done => { resolve = done; }) });
  const start = f.capture.start(true);
  await new Promise(done => setImmediate(done));
  f.emit(frame());
  const cancelled = f.capture.cancel();
  resolve(true); await start; await cancelled;
  assert.equal(await f.capture.stop(), null);
  assert.equal(f.calls.filter(call => Array.isArray(call) && call[0] === false).length, 1);
});
test("invalid event cancels capture, unsubscribes and reports recoverable error", async () => {
  const f = fixture(); await f.capture.start(true);
  f.emit(new Uint8Array(3));
  await new Promise(done => setImmediate(done));
  assert.match(f.errors[0]!.message, /Invalid/);
  assert.equal(await f.capture.stop(), null);
  assert.ok(f.calls.includes("unsubscribe"));
});
test("missing bridge, silence and rejected stop are recoverable", async () => {
  const missing = createEvenAudioCapture(async () => { throw new Error("No bridge"); }, "glasses", () => {}, () => {});
  await assert.rejects(missing.start(true), /No bridge/);
  const silent = fixture(); await silent.capture.start(true);
  await assert.rejects(silent.capture.stop(), /No audible/);
  const rejected = fixture({ rejectStop: true }); await rejected.capture.start(true);
  await assert.rejects(rejected.capture.stop(), /stop was rejected/);
  await assert.rejects(deadline(new Promise(() => {}), "timeout", 5), /timeout/);
});
test("cancel while waiting for bridge never opens audio and a new capture works", async () => {
  const f = fixture();
  let resolve!: (loaded: Awaited<ReturnType<typeof f.load>>) => void;
  const capture = createEvenAudioCapture(() => new Promise(done => { resolve = done; }), "glasses", () => {}, () => {});
  const starting = capture.start(true);
  await capture.cancel();
  resolve(await f.load()); await starting;
  assert.deepEqual(f.calls, []);
  const retry = fixture(); await retry.capture.start(true); await retry.capture.cancel();
});
test("startup rejection is not masked by a stop rejection when audio never opened", async () => {
  const f = fixture({ rejectPage: true, rejectStop: true });
  await assert.rejects(f.capture.start(true), /startup rejected/);
  assert.deepEqual(f.calls, ["prepare"]);
});
test("start and stop rejection retains the original start failure with cleanup guidance", async () => {
  const f = fixture({ rejectStart: true, rejectStop: true });
  await assert.rejects(f.capture.start(true), /start was rejected.*stop was rejected/);
});
test("installed official SDK normalizes array/base64 payload fixtures into PCM bytes", async () => {
  const { AudioEvent, AudioInputSource } = await import("@evenrealities/even_hub_sdk");
  for (const audioPcm of [[0, 128, 255, 127], Buffer.from([0, 128, 255, 127]).toString("base64")]) {
    const event = AudioEvent.fromJson({ audioPcm, source: AudioInputSource.Glasses });
    assert.ok(event.audioPcm instanceof Uint8Array);
    assert.deepEqual([...event.audioPcm], [0, 128, 255, 127]);
    assert.equal(event.source, "glasses");
  }
});
test("wall-clock limit fires once and cancellation removes its timer", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture();
  let limits = 0;
  const capture = createEvenAudioCapture(f.load, "phone", () => {}, () => { limits++; });
  await capture.start(true);
  t.mock.timers.tick(120_000);
  assert.equal(limits, 1);
  await capture.cancel();
  const cancelled = createEvenAudioCapture(f.load, "phone", () => {}, () => { limits++; });
  await cancelled.start(true); await cancelled.cancel();
  t.mock.timers.tick(120_000);
  assert.equal(limits, 1);
});
test("timed-out start closes a late open; pending host command prevents capture overlap", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let resolve!: (ok: boolean) => void;
  const f = fixture({ open: new Promise<boolean>(done => { resolve = done; }) });
  const starting = f.capture.start(true);
  await new Promise(done => setImmediate(done));
  t.mock.timers.tick(6001);
  await new Promise(done => setImmediate(done));
  const overlap = fixture();
  await assert.rejects(overlap.capture.start(true), /still pending/);
  resolve(true);
  await assert.rejects(starting, /start timed out/);
  assert.ok(f.calls.includes("unsubscribe"));
  assert.equal(f.calls.filter(call => Array.isArray(call) && call[0] === false).length, 1);
  await overlap.capture.start(true); await overlap.capture.cancel();
});
