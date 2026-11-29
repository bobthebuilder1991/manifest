# Runtime commands and Android audio

## Scope

The Studio **Use this app by talking or typing** box operates an app; the
**Change it by talking** box edits its definition. They are separate.
Runtime commands propose an allowlisted plan, then require Review / Confirm and run.
The server resolves the signed-in owner's canonical definition and bounded records.
No provider response can execute arbitrary code, grant permissions, or change a schema.

Supported command operations: counter deltas, foreground timer start/resume/pause/reset,
checklist/form actions, collection create/update/delete, list query/search/filter/sort,
reading displayed values and aggregates, screen navigation, hosted Hub navigation and undo.
Plans contain at most eight ordered steps. Data actions commit atomically; multi-step
mutations undo as a group. Replays use bounded receipts. Plans expire after two minutes
and reject intervening definition, data or permission changes. Updates, deletes and resets
require confirmation; the UI also reviews non-destructive plans.

Not supported: background voice, always-on wake words, offline language understanding,
runtime Calendar writes or other external tools. Those commands must return unsupported,
not simulate success. Use the existing Calendar panel's grant and confirmation flow.
Large app context is bounded to 100 records per collection and 70,000 serialized
characters; ambiguous or unavailable records require clarification/manual lookup.
One command cannot refer to the unknown ID of a record it has just created.

## Android Chrome retest after owner republishes

1. Open the published app in Chrome and sign in to the authorized beta account.
2. Open a disposable test app in Studio, not a preserved demo for initial QA.
3. Input source should default to **This device microphone**. G2/Even-phone choices
   should be disabled outside an Even host. A transport does not prove mic permission.
4. Consent, Start recording, say a short prompt, Stop and transcribe. Verify editable
   text appears. No authoring or runtime action should auto-submit.
5. In the runtime command box, request an adjustment to an existing counter, a
   timer start and navigation to another screen. Review the actual action list.
6. Confirm once; check changes and refresh. Retry the same execution request: it
   must not double-apply. Use a separate Undo command and confirm.
7. Ask to delete a disposable record; inspect the plan and cancel first. It must
   remain. Repeat and explicitly confirm, then Undo.
8. Change data manually after reviewing a plan: confirmation must reject stale
   context instead of overwriting the intervening change.

Browser audio is explicitly negotiated as WebM/Opus where available, with Ogg/Opus,
MP4/AAC and browser-default alternatives. The server uses ffmpeg to decode bounded
audio into 16 kHz mono 16-bit PCM WAV before transcription. Upload limit: 10 MiB;
duration: 0.1–120 seconds; transcript: 6,000 characters. Audio is request-local only.
Missing executable errors have sanitized diagnostic reason codes; payloads and
transcripts are not logged. Beta usage is reserved after conversion, before provider access.
Quota rejection remains fail-closed. Build and readiness checks require ffmpeg.

## Official Even host test

Host transport is detected separately from ordinary browser recording. Select
**G2 glasses microphone** or **Phone microphone via Even app** only in a compatible
host, consent and Start. The host must grant the corresponding microphone permission.
The glasses path prepares a capture page before audioControl; the phone path selects
AudioInputSource.Phone explicitly. Actual frames must arrive for the selected source.
Runtime HUD ownership is released before host recording; reconnect after dictation.
This repository's SDK event/PCM fixtures are not physical microphone verification.

## Standalone

Fresh exports include the same safe command executor and a separately configurable
local Node voice service. Read the export's VOICE.md. Manual .ehpk operation stays
offline. The .ehpk alone cannot run the Node provider service.
Service credentials are server-environment-only; no keys or private records are bundled.
Loopback-only, same-origin service, explicit enable switch, one concurrent request,
ten requests per process. Native G2 audio in standalone is not implemented.
Browser recording plus typed commands are available through the opt-in local service.
No mobile LAN service or public hosting is enabled.

## Automated verification commands

```sh
pnpm run typecheck
pnpm --filter @workspace/api-server run test:audio
node --experimental-strip-types --test artifacts/manifest/src/lib/microphone-options.test.ts
pnpm --filter @workspace/manifest run test:audio
pnpm --filter @workspace/manifest-runtime test
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/api-server run test:hud
```

Default runs do **not** call paid providers. Real transcription requires
RUN_LIVE_AUDIO_TEST=1 and an AUDIO_FIXTURE_PATH to the expected public speech fixture.
Real runtime planning requires RUN_LIVE_RUNTIME_COMMAND_TEST=1.
Fixture/provider-opt-in results must be reported separately.
Do not count Node/SDK fixture execution as native GUI or Android device verification.

## Recorded verification for this change

- Runtime suite: 98 passed, 0 failed (including relative-command, semantic-context, threshold-query and host-detection checks).
- Backend integration suite: 20 passed, 0 failed, 5 separate opt-in tests skipped.
- SDK/standalone HUD parity suite: 6 passed, 0 failed.
- Server audio suite: 10 passed, 0 failed, 1 real-provider transcription test skipped.
- Microphone capability/MIME selection: 3 passed.
- SDK audio capture fixtures: 15 passed.
- Full workspace typecheck and frontend/backend production builds passed. Frontend
  emitted non-fatal sourcemap, third-party annotation and large-chunk warnings.
- Production-mode local health/readiness returned 200; unauthenticated status/library
  requests returned 401. This was not a public deployment.
- A fresh standalone source export installed, built, pruned development dependencies,
  and independently launched. Voice-disabled returned 503; foreign-origin returned 403.
  No provider called. Official .ehpk exports passed the CLI in integration tests.
- Signed-in browser QA at 412×915 passed: browser microphone default and disabled
  host-only choices, typed command review without mutation, confirm through the real
  server, score 3 after reload, manual undo and 0 after reload. The planner was a
  fixture response; execution/persistence were real. Only a disposable QA app was
  created/deleted. The disposable development test account remains with no apps.

For subsequent real-provider relative-command results, see RUNTIME-RELATIVE-COMMAND-REPAIR.md.

For the threshold-versus-zero repair, deterministic factual answers, plain-language
authoring, signed-in responsive browser checks and current evidence boundaries, see
THRESHOLD-QUERY-REPAIR.md.
For the nine-case live informal-language matrix, see INFORMAL-LANGUAGE-ACCEPTANCE.md.
Not verified: actual Android
microphone recording after deployment, physical G2 audio, native simulator voice,
and standalone G2 microphone capture. No automatic publish was performed.
