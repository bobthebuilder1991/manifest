# Manifest authoring audio verification

Verified in development on **November 28, 2026**. This document separates deterministic SDK fixtures, mocked browser/provider behavior, real server/provider evidence and physical hardware evidence.

**Physical G2/phone microphone capture through the Even host is UNVERIFIED. No physical glasses were available. No official-simulator microphone pass is claimed.**

## Official contract and prerequisites

Checked the currently installed **`@evenrealities/even_hub_sdk` 0.0.16** (`minAppVersion` **2.2.10**), its `dist/index.d.ts`, its English README and current official documentation:

- [Device APIs — Audio](https://hub.evenrealities.com/docs/build/device-apis#audio), page last updated August 29, 2026.
- [Official device-features reference](https://github.com/even-realities/everything-evenhub/blob/main/plugins/everything-evenhub/skills/device-features/SKILL.md).
- [Packaging permissions](https://hub.evenrealities.com/docs/ship/packaging#permissions-format).

The implementation uses:

| Concern | Verified contract |
| --- | --- |
| Readiness | `waitForEvenAppBridge()`; a resolved bridge does **not** prove a usable native host exists |
| G2 prerequisite | Successful `createStartUpPageContainer(...)` before opening the glasses mic |
| Source selection | Explicit `audioControl(true, AudioInputSource.Glasses)` or `AudioInputSource.Phone`, never an implicit default |
| Capture | `onEvenHubEvent(...)`, `event.audioEvent.source` and `audioPcm: Uint8Array` |
| PCM | 16,000 samples/sec, mono, signed 16-bit **little-endian**, on both sources |
| Stop | Await `audioControl(false)` and check the boolean result; unsubscribe event callback |
| Required host permissions | `g2-microphone` for glasses; `phone-microphone` for host phone |

For a real-device test, open the **Manifest authoring companion** inside an authorized official Even host, with its authoring host package declaring/granting the selected permission. Browser previews do not directly connect over Bluetooth. The G2 choice creates a dedicated dictation startup page on the display. These authoring permissions are **not added to generated user tools or offline exports**. No publishing or authoring host package submission was performed here.

Permission denial has no dedicated permission-introspection API in this integration: a rejected start, startup failure or silent recording is handled explicitly with permission/host guidance. The UI does not claim permission was granted just because a bridge object exists.

## User behavior and consent

- Creation and Studio use the same `VoicePrompt` component.
- Default is **Typed input**. Other clearly named sources are **Browser microphone**, **Official Even SDK · G2 microphone** and **Official Even SDK · phone microphone**.
- Choosing a source, loading a page or signing in never opens a microphone.
- Each recording requires a fresh, unchecked-by-default consent checkbox and a separate **Start recording** click. Changing sources or starting consumes/resets consent.
- Disclosure explains OpenAI transmission, the two-minute automatic stop/transcribe limit, editable review and retention limitations. The SDK choices explicitly say physical G2 capture is unverified.
- Requesting, recording and transcription have visible states. Recording displays an elapsed timer, **Stop and transcribe** and **Cancel dictation**.
- Only Stop or the disclosed two-minute limit requests transcription. A transcript is appended to the current editable draft, not submitted as an authoring instruction. The user must separately press Continue/Build/Apply change.
- Cancel, route change, component disposal, page exit and document hiding invalidate pending work, stop browser tracks, request SDK close, unsubscribe SDK events, clear PCM and abort in-flight fetch. A late permission stream is immediately stopped. Late transcripts are ignored.
- Cancellation never calls compose or changes a saved definition. Cancellation after transmission cannot recall audio already received by the provider.
- An unresolved native open/close command blocks overlapping SDK capture. Typing remains available. If the host does not acknowledge stop, the UI tells the user to close the Even app; a web client cannot guarantee hardware shutdown after a host failure or abrupt process termination.

## Framing, limits and server handling

`dictation-audio.ts` copies normalized SDK frames into bounded request-local memory, preserves signed PCM bytes, and creates a canonical 44-byte RIFF/WAVE PCM header. Audio metadata such as direction and speaker identity is not transmitted.

| Limit | Behavior |
| --- | --- |
| Session time | 120 seconds; explicit UI disclosure of automatic stop/transcribe |
| PCM bytes | 3,840,000 (120 × 16,000 × 2) |
| Frame shape | Nonempty `Uint8Array`, even byte length, at most 65,536 bytes; malformed frames discard the session |
| Frame count | At most 12,000; prevents tiny-frame overhead exhaustion |
| Silence/short capture | At least 0.1 seconds; PCM RMS below 30 is rejected, never sent as a fabricated transcript |
| Browser/upload bytes | 10 MiB; client and Multer enforced |
| Multipart shape | One audio file, two small fields (`consent`, `source`), three total parts |
| Server decoding | ffmpeg converts to bounded 16 kHz mono signed-LE PCM, then a canonical WAV; protocols restricted to input pipe |
| Decoded duration | Over 120 seconds rejected, **not silently truncated**; decoder reads at most 121 seconds |
| Decoder deadline | 20 seconds; kill child on timeout, excessive output or disconnected client |
| Transcription wait | Client deadline 120 seconds; server uses existing OpenAI timeout with retries disabled for this upload |
| Text size | At most 6,000 characters; an append exceeding the draft limit is rejected, not silently truncated |

`POST /api/manifest/transcribe` remains behind existing Clerk authentication, cross-site write protection and per-user costly-operation limits. Its OpenAPI multipart contract now requires `consent=transcription-v1` and `source=browser|even-glasses|even-phone`, in addition to `audio`. Both generated API packages were regenerated.

The consent marker is a required request field. It is not cryptographic proof that a person agreed; the UI asks for consent for every recording. Authentication, upload bounds and supported-source checks still apply to direct API requests.

Provider errors are replaced with a safe, recoverable message. Audio, transcripts, credentials and provider payloads are not logged by this path.

## Reproducible automated evidence

### SDK/PCM fixtures — 15 passed

```sh
pnpm --filter @workspace/manifest run test:audio
```

Includes consent before bridge loading, exact RIFF sizes/sample format, copied frame ownership, signed LE samples, silence, empty/odd/oversized frames, total duration, source filtering, startup-before-open, phone source without startup, start rejection, original-error preservation, stop rejection, missing bridge, cancellation while bridge/open is pending, late-open closure, overlapping native-command exclusion, unsubscribe/timer cleanup and wall-clock limit.

One fixture exercises the **actual installed SDK's `AudioEvent.fromJson`** using both numeric arrays and base64 and confirms normalized `Uint8Array` bytes. Other adapter tests use structural bridge fixtures; they do not emulate hardware or establish microphone quality.

### Server decoder and mocked-provider checks — 5 passed

```sh
pnpm --filter @workspace/api-server run test:audio
```

The ordinary run has five passing tests and **one explicitly skipped opt-in live test**. The five deterministic tests use actual ffmpeg and a mocked provider to verify input consent/source validation, exact decoded WAV samples, invalid audio, upload/duration limits, silence/short input, provider failure, empty/oversized text and cancellation before provider contact.

### Real transcription fixture — 1 separately verified, no provider mock

Public speech fixture: [OpenAI Whisper `tests/jfk.flac`](https://raw.githubusercontent.com/openai/whisper/main/tests/jfk.flac).

- Download size: **1,152,693 bytes**.
- SHA-256: `63a4b1e4c1dc655ac70961ffbf518acd249df237e5a0152faae9a4a836949715`.
- Stored locally only under ignored `generated-artifacts/audio/`; not committed or shipped.
- Reproduce from the workspace root:

```sh
mkdir -p generated-artifacts/audio
curl -fLsS https://raw.githubusercontent.com/openai/whisper/main/tests/jfk.flac \
  -o generated-artifacts/audio/jfk.flac
RUN_LIVE_AUDIO_TEST=1 \
  AUDIO_FIXTURE_PATH="$PWD/generated-artifacts/audio/jfk.flac" \
  pnpm --filter @workspace/api-server run test:audio
```

Result: **6 passed, 0 skipped**, including the five deterministic checks and **one real `gpt-4o-mini-transcribe` call** through the existing OpenAI integration. Real assertions require “ask not” and “country”; these are not mocked responses. This establishes service compatibility with the public speech recording, not physical SDK capture.

`pnpm run typecheck` also passed across the workspace.

## One focused signed-in browser journey

A fresh isolated development Clerk test user exercised the completed creation/Studio flow. The tester created and then deleted its own private counter app; no existing user definitions were edited.

Verified:

1. All four sources, typed fallback, disabled start before consent, disclosure, reset consent after start and no automatic microphone/transcription/compose on source selection.
2. Browser recording indicator, Stop, editable appended transcript and manual review with **browser-only `getUserMedia`/`MediaRecorder` fixtures** producing a valid 0.5-second WAV. The successful UI transcript used a **mocked HTTP response**; checked real multipart fields `consent` and `source`.
3. Cancel during recording sent no transcription, stopped tracks and preserved text. Cancel during a delayed transcription ignored its eventual response.
4. Studio had the same source/consent controls; cancellation preserved version, records and updated time. Navigating away during delayed browser permission stopped the late stream and sent no transcription.
5. A **separate real authenticated multipart upload** of the public JFK fixture traversed Multer → ffmpeg → OpenAI and returned **HTTP 200** with “ask not what your country can do for you”. Anonymous upload returned **401**; authenticated upload without consent returned **400**.
6. The test app was removed afterward (DELETE 204, subsequent GET 404).

**Finding and correction:** The initial browser run reported a misleading SDK “stop was rejected” message when the startup page had failed before any audio open. The official SDK had initialized a bridge in the ordinary browser, so missing native support appeared as startup rejection, not a readiness timeout. Corrected by preserving the startup error, not issuing audio close before an open was attempted, and explicitly mentioning the missing official host in startup-rejection guidance. The two regression tests for startup/cleanup error preservation passed afterward. The full browser journey was **not rerun** for this small error-handling fix; its initial overall verdict was failure because of that message. All other journey assertions above passed. Actual absent-bridge timeout, normalized audio events, native command timeout and invalid frames were covered by deterministic tests, not a real SDK browser-host capture.

Not established: real desktop/mobile browser microphone quality or OS permission prompts; native WebView sign-in/microphone permission interaction; G2 mic transmission, processed PCM timing/quality or disconnect behavior; physical host stop acknowledgement after navigation; simulator rendering/audio capture. Those require supported browsers and physical/graphical-host access.

## Retention and scope

- Browser chunks and SDK PCM are in memory only, released after stop/cancel/error and normal garbage collection; no audio is put in browser storage.
- Multer uses memory storage. Server decoder input/output is held in request-local buffers, never written to disk, App Storage or the database. Request buffers are dereferenced after processing; this is not a secure-memory-zeroing guarantee.
- The server sends canonical WAV to OpenAI using its existing integration. Provider-side retention/deletion rules still apply; this implementation does not claim zero provider retention or immediate deletion. Cancelling an upload does not revoke data already transmitted.
- Returned text stays in the editable authoring draft until the user separately submits it. A submitted prompt follows existing app/conversation persistence behavior. Cancelling does not create a prompt/conversation entry.
- The only retained audio fixture is the deliberately downloaded **public** speech file in an ignored verification directory.
- No speech playback, streaming conversation, background listening, arbitrary runtime code, saved-definition migration, AI credentials in generated exports, public deployment or publication was added.
