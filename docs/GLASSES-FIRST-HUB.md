# Glasses-first Manifest Hub

## Scope and evidence

The authenticated hosted `/hub` route keeps a single official Even capture session while switching between the private Manifest library and generated apps. It uses the existing semantic runtime, owner-scoped services, record persistence, native graphics/text fallback, menu, app focus and timers.

**Important entrypoint blocker:** `/hub` is a React companion-web route. This change does not create an installable Manifest `.ehpk` that boots that route in the official Even WebView, nor a native sign-in/session handoff for that package. The `Connect glasses` button succeeds only if the page is already running in an official host that exposes the SDK bridge. Ordinary phone/desktop browsers and the current generic standalone app exports do not provide that bridge. Do not treat this hosted slice as a working glasses-first product until a supported, authenticated native entrypoint is built and tested.

This boundary matches Even's current deployment model: Even Hub apps are web apps packaged as `.ehpk` and run through the phone app/SDK; remote requests require the app's explicit network whitelist. See [Even architecture](https://hub.evenrealities.com/docs/get-started/architecture), [packaging and permissions](https://hub.evenrealities.com/docs/ship/packaging), and [network FAQ](https://hub.evenrealities.com/docs/reference/faq). This implementation has not supplied that package, declared a remote-hosting permission/whitelist, or designed an authenticated device-pairing token. It does not embed a Clerk session or API secret as a workaround.

**This is not a wake-word system.** A host menu gesture starts one explicitly consented recording. The official SDK adapter requests `audioControl(true, AudioInputSource.Glasses)`, subscribes to official `audioEvent.audioPcm`, and closes with `audioControl(false)`. PCM is 16 kHz, signed 16-bit little-endian mono, packaged as WAV and sent to the existing authenticated transcription service. Source metadata is `even-glasses`. Audio is bounded and not logged or saved by this client.

The host must declare/allow `g2-microphone` and keep its WebView/JavaScript transport available. SDK availability does **not** prove that a simulator supplies audio or a physical microphone permission was granted. Recording/listening, locked-phone/background operation, gesture delivery during capture, Bluetooth, and real G2 acoustics remain native verification tasks. No automatic speech wake-up, silent recording, background service or always-on microphone is claimed.

## Setup once, then use host gestures

1. After a native entrypoint exists, publish the hosted companion manually. Sign in and open **Dashboard → Open glasses-first Manifest Hub** (`/hub`) during setup.
2. In the official Even host, allow the required microphone permission. Check the recording/transcription consent checkbox in Manifest. Connect the official host. Ordinary Chrome has no G2 transport; use the existing dashboard browser microphone or typed fallback there.
3. On the glasses host, **Menu → Speak to Manifest**. The HUD changes from requesting to **LISTENING · microphone on** only after SDK start is acknowledged.
4. Speak a natural request, for example a novel checklist or observation tool. **Click** stops and transcribes when the host forwards clicks during recording. Alternatively **Menu → Stop listening**, or wait for the **20-second safety limit**. If neither gesture is forwarded by the host during capture, the safety limit is the fallback—not an assertion about host gesture support.
5. Review every HUD page with Up/Down and Click. The exact intent is reviewed before generation/edit. The existing composer then generates, validates, migrates where needed, and **saves privately**. A clarification is shown on the HUD; start another recording and answer naturally. The original request/question are carried forward.
6. Choose **Launch saved app**, or speak “Open it.” The app uses its existing SDK controls, focus, timer rendering and persistence. **Menu → App screens** opens an accessible list backed by stable screen IDs.
7. **Menu → Speak to Manifest** also accepts app operations, edits, app switching, questions, and return to Hub. The owner-grounded semantic router separates definition edits from operations. Operations go through the existing validated intent planner and exact one-use execution review.
8. For a sensitive operation, read all review pages and select **Confirm once** or speak an explicit approval after review. Calendar writes include full title, local start/end, timezone and primary calendar; no public submission or invitation sending is implied. Cancellation consumes/discards the pending review and does not authorize a write.
9. **Menu → Manifest Hub** returns to the Hub. OAuth, new app grants, sign-in and unsupported host steps intentionally hand off to the companion links. Microphone consent is session-local; reload requires consent again.

The OS double-click/exit behavior is not remapped into two clicks. Generated-app exits drain accepted manual actions through the existing queue and use the official shutdown/confirmation path. Closing the host while an API write is already in flight cannot guarantee its network outcome; refresh the library before repeating an uncertain create/edit. No automatic mutation retry is performed.

## Privacy and lifecycle

- No page rebuild to acquire the microphone: the Hub audio adapter reuses the active capture owner and preserves independent SDK gesture listeners.
- SDK close completes before transcription, and capture registration is reasserted afterward.
- Backgrounding, route disposal, host loss and cancellation invalidate late transcription/planner results, clear private presentations/reviews and request microphone close.
- A newly completed Calendar operation does not reveal its content automatically. Choose **Show Calendar result**. Calendar presentations expire after 60 seconds idle / five minutes absolute; navigation refreshes the idle timeout only.
- No owner library IDs outside the supplied account context can be selected by provider output. No arbitrary code, new permissions, OAuth credentials or public submission capability is exposed to the interpreter.
- Host permission/capture failures are reported; no browser audio is substituted while the interface says “glasses.”

## Private packaging is not public distribution

“Prepare it for publishing” means validate and prepare **private downloadable artifacts** for owner review. It does not share an app, upload to Even Hub, submit a listing, bypass review or publish production. The owner must download/review and complete the official portal steps separately.

This hosted Hub depends on authenticated Manifest generation/transcription/planning services and account setup; it is not an offline autonomous app generator. Existing independent exports retain their manual controls and configured service limitations. Standalone Calendar OAuth remains explicitly unsupported and permission-bearing packages are rejected rather than falsely advertised as offline-capable.

## Reproducible checks and limitations

```
pnpm --filter @workspace/manifest-runtime test
pnpm --filter @workspace/api-server test:hub
pnpm --filter @workspace/api-server test:hud
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/api-server test:audio
pnpm run typecheck
PORT=5000 BASE_PATH=/ pnpm run build
node scripts/prepare-glasses-hub-ui-fixture.mjs
```

The last command creates an ignored, isolated browser fixture under `generated-artifacts/glasses-hub-ui/`. It bundles the **actual Hub page/controller and SDK adapter**, replacing SDK transport, account shell, provider/API responses and transcription with synthetic fixtures. It is not a production route or auth bypass. No real owner records, audio, provider jobs or Calendar writes are used. Its success is browser/SDK-contract evidence only, **not a native simulator or hardware pass**.

Native acceptance is currently blocked by the missing Hub package/entrypoint and authenticated session handoff. Once that exists, repeat create → clarification → private save → launch → operate → edit → library switch → Hub with a novel app; reject a review; test missing grants, permission denial, silence, stop/cancel, 20-second stop, disconnect/reconnect, long reviews, mandatory host exit, uncertain network results, and restored persisted records. Verify microphone audio itself on physical G2. Use a disposable app and do not submit publicly during this test.
