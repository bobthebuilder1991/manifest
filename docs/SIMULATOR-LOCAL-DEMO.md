# Simulator and independent release verification

Verified locally on **November 28, 2026**, without publishing, Even Hub login/upload, Calendar writes or physical G2/R1 hardware. See [machine-readable results](release-verification.json) and [status](MANIFEST-STATUS.md).

## Evidence standard

These are separate checks:

1. **Build / Package Ready**: compile trusted source and pack a nonempty `.ehpk` with the official CLI.
2. **Independent browser**: install the downloaded source's dependencies, build, run its own HTTP server, and exercise local data without Manifest authentication.
3. **Official simulator**: obtain a genuine WebView PNG and a nonblank **576 × 288 RGBA** glasses framebuffer; send input and verify that decoded pixels change. Ping and accepted input alone are not a pass.
4. **Beta Tested**: physical-device beta testing. A simulator pass would not establish this.
5. **Approved for Publication**: owner's review outcome in Even Hub. No upload or submission was made.

The export's `TEST-REPORT.json` describes checks performed **during that export**. Subsequent independent verification belongs to the separate results here; do not rewrite the original archive to imply those later checks ran inside Publish.

## Reproducible graphical demo

Prerequisites: repository dependencies installed with pnpm, supported Node (this run used Node 24), and a working graphical desktop. On Linux, install the official simulator's GTK/WebKitGTK/system graphics prerequisites using your OS-supported setup. A reachable X server without a working WebKit EGL surface is insufficient. The npm wrapper selects the native simulator for the host platform/architecture.

From the repository root:

```sh
# Fast CI check: builds current main runtime AND collection-query dependency.
# Does not start a simulator and must not be reported as a render pass.
pnpm --filter @workspace/api-server run test:simulator:build

# On a graphical desktop: build, serve, launch, capture, click and compare.
pnpm --filter @workspace/api-server run test:simulator

# Optional, explicit Linux CI attempts; not guaranteed to work:
pnpm --filter @workspace/api-server run test:simulator --xvfb
pnpm --filter @workspace/api-server run test:simulator --xvfb --software
```

The test starts a private ephemeral static server, builds a deterministic **Counter / People** demo from the current exported runtime, and uses the installed official simulator. It waits at least 4.5 seconds after ping, saves startup console output, validates the WebView PNG, checks lit pixels through **alpha > 0**, clicks the focused counter, then compares decoded framebuffer hashes. It fails on missing/blank frames, unchanged input output or uncaught app errors. It uses request timeouts and terminates child processes; no automation server is left running after the test.

Each run prints a retained evidence directory under ignored `generated-artifacts/manifest-simulator/smoke-*`:

- `result.json`, source, definition, and built demo
- `simulator.log` and `startup-console.json`
- **On successful capture only:** `webview.png`, `before.png`, `after.png`, `final-console.json`

`generated-artifacts/manifest-simulator/latest-result.json` points to the latest run, which might be **build-only**. Inspect `mode`, `rendered` and `inputChanged`, not just the command's existence or its last ping. Failed runs intentionally exit nonzero and retain logs, not fabricated images. Evidence can contain test data; keep it ignored.

### Interactive desktop workflow

```sh
pnpm --filter @workspace/api-server run test:simulator --demo
# Keep this terminal running. It prints an ephemeral demo URL and the exact
# simulator command. Run that command in another terminal, for example:
pnpm --filter @workspace/api-server exec evenhub-simulator \
  http://127.0.0.1:PRINTED_PORT --automation-port 9898 --no-glow
```

The demo has a counter starting at 0. Wait for the bridge to become active, capture the WebView and glasses, press **Click**, and confirm **Count: 1** on the simulator's glasses display. Up/Down moves focus or screens; Double Click at root requests the system exit-confirmation dialog. The People screen has a form on the WebView, not a glasses keyboard.

Capture using the simulator screenshot button, or from a third terminal:

```sh
mkdir -p generated-artifacts/manual-simulator
curl --fail http://127.0.0.1:9898/api/console \
  -o generated-artifacts/manual-simulator/startup-console.json
curl --fail http://127.0.0.1:9898/api/screenshot/webview \
  -o generated-artifacts/manual-simulator/webview.png
curl --fail http://127.0.0.1:9898/api/screenshot/glasses \
  -o generated-artifacts/manual-simulator/before.png
curl --fail -X POST http://127.0.0.1:9898/api/input \
  -H 'Content-Type: application/json' -d '{"action":"click"}'
sleep 1
curl --fail http://127.0.0.1:9898/api/screenshot/glasses \
  -o generated-artifacts/manual-simulator/after.png
```

Use the automated harness for PNG dimensions, lit pixels and decoded-image comparison; a 200 input response does not prove delivery. Keep the framebuffer RGBA: RGB conversion loses the brightness/foreground distinction. Stop the simulator and demo with Ctrl-C.

### This environment's bounded investigation

Installed tooling: SDK **0.0.16**, CLI **0.2.0**, simulator **0.9.5**, Linux x64. Current CLI help agrees with the pack/build/app commands. The simulator documentation still describes 0.9.3 and HTML-canvas WebView capture; the installed 0.9.5 README specifies native Linux WebKitGTK snapshots instead. Follow installed behavior when examples lag.

Exactly three rendering configurations were attempted:

| Configuration | Build | Automation | WebView | Result |
|---|---|---|---|---|
| Existing X display `DISPLAY=:0` | Pass | Ping pass | HTTP 500 | Blocked |
| Fresh Xvfb, GLX/Render extensions | Pass | Ping pass | HTTP 500 | Blocked |
| Fresh Xvfb + software GL + disabled DMA-BUF renderer | Pass | Ping pass | HTTP 500 | Blocked |

All three emitted `Could not create default EGL display: EGL_BAD_PARAMETER. Aborting...`; snapshot response: `There was an error creating the snapshot`. Startup console was empty. There are **zero verified simulator frames and zero verified input-driven changes**. No physical-device conclusion follows.

Mesa software drivers exist in Nix, but no `/dev/dri` device or standard system EGL-vendor registration directory was available during inspection. That supports an environment/graphics-initialization diagnosis; it does **not** prove a specific missing driver is the sole cause. No system library replacement, driver path injection, sandbox disabling or further blind EGL retries were performed. A working graphical host is the next appropriate place to run this guide.

The software configuration uses Mesa's `LIBGL_ALWAYS_SOFTWARE=1` and WebKitGTK's `WEBKIT_DISABLE_DMABUF_RENDERER=1`; Xvfb selects GTK's `GDK_BACKEND=x11`. These are upstream graphics controls, not invented Even CLI flags.

## Signed-in export → independent server

Use a new synthetic account and a newly generated app only. Never add fixtures to an existing user's app.

1. Sign in to Manifest, create an offline inventory with a record form and searchable list, open **Publish**, validate and export.
2. Record the actual export response and download **Source** and **Package (.ehpk)** through the authenticated UI. Expect `packageReady: true`, `betaTested: false`, `approvedForPublication: false`.
3. Extract the source into its own directory. Do not symlink repository dependencies, carry over Manifest cookies, intercept browser requests, or copy cloud records.
4. From the extracted source:

   ```sh
   npm install
   npm run build
   npm run pack
   # Long-running local process; use a separate terminal:
   PORT=5173 node serve.mjs
   # Or the README's combined build + server command:
   npm run dev
   ```

5. Open `http://127.0.0.1:5173/` in a fresh browser context with no Manifest session. This URL is for the independent server, not the companion's preview routing. Check `/`, `/index.html`, `/main.js`, `/icon.png` return 200 and an unknown path returns 404.
6. Add **Alpha wrench** and **Beta clamp**, verify both in the list, apply matching and nonmatching searches, reload while a search is active, and verify both query and data persistence. Clear the query and verify both return.
7. No Even bridge exists in an ordinary browser; an explicit browser-preview/bridge rejection is expected and is **not** a device or simulator connection.
8. Stop the server and remove only the synthetic cloud app after retaining evidence. Standalone local data belongs to that browser origin and package ID; changing the port changes its storage origin.

The source must include `src/main.ts`, `src/runtime.ts`, **`src/collection-query.ts`**, `definition.json`, `app.json`, listing metadata, icon, previews, `build.mjs`, `serve.mjs`, package metadata, README, privacy, release notes and test report. Source archives include compiled `dist`, but no Manifest records, credentials, session or `node_modules`. Independent install/build/pack must still run; precompiled `dist` alone is insufficient evidence.

## Non-public production checks

```sh
pnpm run typecheck
pnpm --filter @workspace/manifest-runtime test
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/api-server run build
PORT=22357 BASE_PATH=/ NODE_ENV=production \
  pnpm --filter @workspace/manifest run build
pnpm --filter @workspace/api-server run test:production
```

`test:production` starts the exact built backend entrypoint with `NODE_ENV=production` on a free loopback port, checks `/api/healthz` and public status (200), signed-out private apps (401), verifies built frontend asset references exist, then stops it. It inherits the local workflow environment without printing secrets. It does not simulate production credentials or perform writes. A preliminary fixed-port launch collided with an existing listener; the reproducible check allocates its own free port instead.

Artifact launch configuration was inspected without edits: API builds with `pnpm --filter @workspace/api-server run build`, starts `node --enable-source-maps artifacts/api-server/dist/index.mjs` from repository root on port 8080, and uses `/api/healthz`. Frontend builds to `artifacts/manifest/dist/public`, serves static files at `/`, and rewrites deep links to `index.html`. API `/api` routing remains separate. `PORT` and frontend `BASE_PATH` are required build/launch inputs.

### Readiness gaps, not a deployment claim

- Runtime export compilation imports **external `esbuild`**, but it is declared only as a backend development dependency. The local build/launch used the full workspace install; a production-only install that drops it is not proven safe.
- Runtime exports also need `sharp` native binaries, official CLI + its WASM, writable generated-output storage, and the original runtime TypeScript files at repository-relative paths. Packaging is not contained in the backend bundle alone.
- The packer may contact npm for the SDK's minimum Even App version. In this run it stamped **2.2.10** for SDK 0.0.16; offline fallback warnings must be inspected.
- No clean production-only installation, production database/schema, live Clerk environment, actual static-host rewrites, public routing/TLS, autoscale persistence, connector behavior or production load test was performed. A healthy local route is not a production database readiness check.
- Export downloads are process-local/temporary; restarts and multiple instances need durable release storage before reliable production release delivery.
- Frontend build warns about a bundle over 500 kB; this is a performance warning, not a failed build.
- Physical timing, BLE, lifecycle, firmware compatibility, readability, offline phone installation, device permissions and store approval remain unverified.

## Recorded run

One newly generated **Inventory Check** app under a new synthetic Clerk identity was exported through the real signed-in Publish UI (HTTP **200**, 2,179 ms). Its 21-entry source archive was **202,011 bytes**; the downloaded official package was **149,083 bytes**. All **14/14** required-file checks passed; the copied query source matched the shared source byte-for-byte. A 12-pattern credential/cloud-data scan found zero matching files; this is a scan result, not a general security certification. The generated package ID is intentionally present and is not a credential.

Independent `npm install --no-audit --no-fund` added five packages; build and pack exited zero. The rebuilt `.ehpk` matched the download byte-for-byte:

```text
203338e3ee10cd9b1b1155fa6f30275c6e89aab257e581a3251fa4550c1da8d4
```

Standalone browser checks used the actual `PORT=5174 node serve.mjs` process launched with persistent background tooling, not browser interception. The four documented assets returned 200; an unknown route returned 404. A fresh cookie-free context added **Alpha wrench (2)** and **Beta clamp (5)**, saw two records, searched `wrench` (one), searched `zzqx` (zero), reloaded with the query still applied, then cleared it and saw both stored records. Only same-origin requests were observed. Ordinary-browser startup reported bridge rejection code 1, not a successful Even connection.

Evidence in ignored `generated-artifacts/release-verification/`:

| Evidence | Location |
|---|---|
| Complete browser run, commands, cleanup, byte sizes | `browser-results.json` |
| Signed-in release stages | `screenshots/01-export-release-stages.png`, `screenshots/01b-release-stages.png` |
| Matching search | `screenshots/standalone-search-wrench-match.png` |
| Nonmatching search | `screenshots/standalone-search-nonmatch.png` |
| Persisted records after reload and Clear | `screenshots/standalone-after-reload-clear-all.png` |
| Local production entrypoint checks | `production-smoke.json`, `production-smoke.log` |
| Three failed simulator approaches | `simulator-existing.log`, `simulator-xvfb.log`, `simulator-software.log` |
| Independent install/build/pack | `logs/npm-install.log`, `logs/npm-build.log`, `logs/npm-pack.log` |

The tester captured reload/query persistence directly, but did not save a separate reload-only image; the before-clear and after-clear images support the reported sequence. Download completion and byte sizes were captured, but **download response status events were not**. The export POST status was captured.

Cleanup: the newly generated app returned 200 before owner-scoped deletion, DELETE returned **204**, subsequent GET returned **404**, and that new owner's app list was empty. No pre-existing app was changed. Transient test servers were stopped. Test identity details remain only in ignored evidence, not this guide.

Other verification: **36/36** runtime tests; backend **10 passed, 5 opt-in live tests skipped**; workspace types, frontend production build, backend production build and **3/3** read-only production HTTP assertions passed. No live Calendar write or new audio capture was performed. The frontend's normal development-key warning is not a production-key verification.

## References

- [Official simulator/testing](https://hub.evenrealities.com/docs/test/simulator)
- [Testing modes](https://hub.evenrealities.com/docs/test/)
- [CLI builds and SDK floor](https://hub.evenrealities.com/docs/cli/builds)
- [CLI apps and icon/listing rules](https://hub.evenrealities.com/docs/cli/apps)
- [CLI overview and supported Node releases](https://hub.evenrealities.com/docs/cli/index)
- [Mesa environment variables](https://docs.mesa3d.org/envvars.html)
- [GTK backend environment selection](https://docs.gtk.org/gtk3/running.html)
- [WebKitGTK upstream DMA-BUF environment control](https://github.com/WebKit/WebKit/blob/webkitgtk-2.48.0/Source/WebKit/UIProcess/gtk/AcceleratedBackingStoreDMABuf.cpp)
- Installed `@evenrealities/evenhub-simulator/README.md` and both installed CLI `--help` outputs.
