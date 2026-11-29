# Installable Manifest Hub and owner pairing — November 29, 2026

This is the current entrypoint/security supplement to the earlier submission
freeze. The known-good production demo and its source fallback remain preserved.
No production deployment, public submission or real Calendar write is performed.

## What is implemented

- A bundled local HTML/React entrypoint, not a redirect into a Clerk login page.
  It declares official SDK 0.0.16, Even app floor 2.2.10, `g2-microphone`, and
  only the exact HTTPS Manifest service origin in its network whitelist.
- A public five-minute pairing challenge grants no account access. The signed-in
  companion owner opens `/pair-device`, enters the exact eight-character code
  displayed on their own glasses, and explicitly approves one-hour account
  control. Optional recording/transcription consent starts **off**.
- Pairing requires a separate random 256-bit device secret. Approval and
  redemption are row-locked; the credential is returned exactly once. A lost
  redemption response requires a new pairing, not a replay. Only credential
  hashes are stored in PostgreSQL. Session access is bound to the approving
  owner, expires after one hour, and can be revoked from `/pair-device`.
- After pairing, the packaged Hub connects and displays its HUD automatically.
  It reuses the same create/clarify/review/private-save/launch/edit/switch/
  operate/prepare controller as hosted `/hub`, not a separate command engine.
- The device API is an allowlisted, cookie-free namespace. It cannot establish
  OAuth connections, grant new tools, share/delete apps, manage other sessions,
  or submit publicly. Existing owner isolation, beta limits, app permissions,
  Calendar grants, one-use write review and validated runtime execution remain.
- A deliberate **Menu → Speak to Manifest** starts a single recording after
  consent. Click or **Menu → Stop listening** stops it if the host forwards the
  event; twenty seconds is the safety limit. Actual SDK acknowledgement precedes
  the Listening state. PCM becomes WAV and uses the existing transcription path.
  No wake word, always-on capture or phone browser microphone is substituted.
- Revocation is checked on every request; a fifteen-second heartbeat also
  leaves the Hub, closes recording and starts fresh pairing. Backgrounding,
  disposal and cancellation retain the existing microphone/privacy cleanup.
  Revocation cannot undo a write already accepted by the server.

### Credential storage decision

Official SDK `setLocalStorage`/`getLocalStorage` do **not** document an encrypted
credential vault. This implementation therefore keeps the bearer credential
only in JavaScript memory, never SDK/browser local storage, app JSON, a URL,
logs, a generated app or the package. Closing/reloading the host requires
pairing again. This is intentionally not advertised as persistent secure
hardware storage. Closing sends a best-effort revocation; expiry and companion
revocation remain the guarantees if a network request cannot complete.

All device requests use HTTPS and omit cookies. Cross-origin responses are
enabled only for `/api/device`, which accepts its explicit opaque device token,
not ambient Clerk cookies. Existing companion CORS/CSRF policy is unchanged.
The device token is never sent outside that exact origin and namespace.

## Build and run on Windows

Use the current sanitized repository with Node 24/pnpm 10:

```powershell
pnpm install --frozen-lockfile
node scripts/build-native-hub.mjs
```

Outputs:

- `generated-artifacts/manifest-native-hub/Manifest-Hub.ehpk`
- `generated-artifacts/manifest-native-hub/app.json`
- `generated-artifacts/manifest-native-hub/dist/index.html`
- `generated-artifacts/manifest-native-hub/icon.png` (24×24)
- `generated-artifacts/manifest-native-hub/PRIVACY.md`
- `generated-artifacts/manifest-native-hub/app-listing.json` (owner-review draft)

For an official **graphical Windows simulator** run, serve the actual bundled
entrypoint. These are two separate terminals:

```powershell
npx --yes http-server@14.1.1 generated-artifacts/manifest-native-hub/dist -p 5174 -a 127.0.0.1 -c-1
```

```powershell
npx --yes @evenrealities/evenhub-simulator@0.9.5 http://127.0.0.1:5174/
```

The installed simulator accepts a **URL**, not an `.ehpk` filename. For physical
installation use the official Even developer/private-beta workflow. Account
login and namespace availability are separate from local packing:

```powershell
pnpm --filter @workspace/api-server exec evenhub login
pnpm --filter @workspace/api-server exec evenhub self-check
```

The supplied `com.manifest.hub` package ID is not claimed as an allocated Even
namespace. Verify it against the developer account; if required, change only
`artifacts/manifest/native-hub.config.json` to the owner's valid package ID and
rebuild. No account login, private draft upload, beta promotion, public listing
or store approval is performed by the build script.

## Manual republish before testing the production-backed package

1. Preserve a recording of the existing working ConnectIQ/Court Ledger demo.
2. In Replit Publishing, manually publish the prepared source. Review the
   additive `manifest_device_links` table in the schema diff. Do **not** choose
   overwrite-data, reset, rename or deletion of existing tables/records.
   Replit Publish applies the development schema; no deploy/startup DDL exists.
3. Wait for the release to succeed. Open the published `/pair-device` while
   signed in. It should display the new approval controls and device sessions.
4. The published `/api/device/package` should download a binary named
   `Manifest-Hub.ehpk`, not HTML or a sign-in page. The API production build
   includes this static credential-free artifact; it is not an in-memory
   per-user export cache.
5. Start the package/simulator URL. Read the code on the glasses HUD and approve
   that exact code on the signed-in published companion, with optional recording
   consent. Do not copy a code someone sends you. After approval the Hub opens
   automatically without another companion Connect click.

The package service origin is public configuration, currently
`https://peaceful-dental-cylinders.replit.app`. A different deployment must update
the config and rebuild, not embed a session or provider secret.

## Native acceptance procedure

1. Deny recording consent once: no audio capture; typed companion controls remain.
   Revoke that session and pair again with consent for the voice test.
2. **Menu → Speak to Manifest**, then ask for a novel personal tool. Stop with
   Click/Menu or the twenty-second safety limit. Confirm that the HUD shows
   requesting, Listening, stopping/transcribing and review/error accurately.
3. Read every review page. Confirm privately; answer genuine clarification by
   another explicit recording. Verify private save, then “Open it.”
4. Operate it, edit its definition, reopen from Your library, switch another
   private app and return via **Menu → Manifest Hub**. Verify saved state survives.
   Do not use the owner's existing demo apps for destructive testing.
5. Prepare a permission-free app's package privately. A Calendar-dependent
   standalone export still reports unsupported portable OAuth; it must not
   silently copy hosted grants or credentials.
6. Only if already connected/granted, request an authorized agenda explicitly.
   Verify agenda navigation/details/Close never change the underlying app.
   For scheduling, inspect full title/date/timezone/start/end/calendar and
   **cancel** the write during this acceptance test—no real event is required.
7. Revoke the device while listening: recording should close, requests should
   reject, and fresh pairing should appear within fifteen seconds plus network
   latency. Test expiry/replay, reconnect and host close/reopen.
8. Verify ordinary single clicks versus host-classified double-click, mandatory
   OS exit confirmation, input focus and interrupted pending writes. One
   double-click event is never converted into two app mutations.

## Verification boundaries

Pairing/owner isolation/expiry/replay/revocation use real development PostgreSQL
and actual routes in automated integration tests. Transport tests cover
cookie omission, origin scoping, multipart audio and stale responses. The SDK
suite uses the installed official parser and verifies replacing pairing menus
with Hub menus without duplicate listeners. Controller fixtures cover private
creation/save/launch/edit, runtime review and package preparation.

`scripts/prepare-native-hub-ui-fixture.mjs <HTTPS-development-origin>` explicitly
mocks SDK transport, PCM, transcription and Hub interpretation while using the
real development pairing API. It is not deployed, not an auth bypass and not
native simulator/microphone evidence. The full suite counts and browser result
are reported separately with delivery.

`node scripts/test-native-hub-build.mjs` packs in both caller environments and
checks identical browser payloads, no `jsxDEV` calls/unresolved Node references,
no remote font import, and restoration of the caller environment. The builder
explicitly normalizes Vite's production mode: a JavaScript define alone does not
control JSX transforms or conditional dependency resolution. Official EHPK
container stamps may differ between pack runs; delivery checksums identify the
specific files delivered, not a promise that a future pack has identical bytes.

Official CLI pack success is verified locally. Interactive developer self-check
was blocked by missing Even login. Actual Windows rendering/installation,
microphone acoustics, locked-phone behavior, R1 and physical G2 remain unverified
in this environment. There were no new paid live-provider or Google write tests.
The preserved production demo is founder-confirmed evidence, not a new native
Hub acceptance pass. Internet/account access is required; this Hub is not an
offline autonomous app generator.

Official references: [device APIs](https://hub.evenrealities.com/docs/build/device-apis),
[networking](https://hub.evenrealities.com/docs/build/networking),
[packaging](https://hub.evenrealities.com/docs/ship/packaging).
