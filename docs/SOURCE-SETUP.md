# Complete Manifest source: reproducible setup

This repository includes the React/TypeScript companion, Node API, constrained
runtime, schema, tests, official SDK bridge, independent export templates and
lockfile. It does **not** include the owner's saved apps, database contents,
Google tokens, provider credentials, private Git history or generated releases.
MIT license: Copyright (c) 2026 Todd Sheridan, as approved by the owner.

## Requirements

- Node 24 and pnpm 10; PostgreSQL for the full companion.
- Your own Clerk application and OpenAI-compatible provider for authenticated AI.
- Optional personal Google OAuth web client and a private 32-byte base64 encryption
  key for Calendar. Never reuse a value posted in chat or commit real keys.
- A graphical Windows/macOS/supported Linux host for official simulator rendering.
- Optional Caddy for simple local same-origin routing; no paid hosting is required.

```sh
pnpm install --frozen-lockfile
cp .env.example .env
# Fill only the settings you need with your own local configuration.
# POSIX shell: export values before launching each service.
set -a; . ./.env; set +a
```

The example leaves paid operations disabled. Do not enable billables, set live
test flags, or copy production credentials merely to run fixture tests.
For intentional live testing, review `docs/CONTROLLED-BETA-OPERATIONS.md` and
configure your own Clerk tester ID and conservative limits explicitly.

## Database schema and migration safety

Schema source is `lib/db/src/schema/` (including additive device links); configuration is
`lib/db/drizzle.config.ts`. There is no versioned SQL migration directory to
restore. On a **new disposable database only**, review and apply:

```sh
pnpm --filter @workspace/db run push
```

Do not run `push-force`, reset a database, or treat schema source as a backup.
For existing data, take a backup and review Drizzle's proposed changes before
applying them. Shared beta control tables are required and fail closed if absent.
Definition edits and rollback retain records; that is not a substitute for a
database backup. No source export contains the owner's records.

## Same-origin local companion

The web app calls `/api`; Vite does not proxy that route on its own.
Start these two processes with your local environment loaded:

```sh
# Terminal 1
PORT=3000 pnpm --filter @workspace/api-server run dev
# Terminal 2
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/manifest run dev
```

Route one local origin to both using Caddy with this Caddyfile:

```caddyfile
http://localhost:5000 {
    handle /api/* {
        reverse_proxy localhost:3000
    }
    handle {
        reverse_proxy localhost:5173
    }
}
```

Run `caddy run --config Caddyfile` and open `http://localhost:5000`.
Register this local origin in your own Clerk configuration. With local Calendar,
register exactly `http://localhost:5000/api/manifest/calendar/callback` with
Google and use that value in your own environment. See `docs/CALENDAR-OAUTH.md`
for scopes and configuration. Each user connects separately; writes require
an explicit review. A remote phone cannot reach a PC's `localhost`; use an
appropriately secured HTTPS development origin for microphone/OAuth phone tests.
These are setup instructions, not evidence of a fresh external-account login.

## Offline/fixture verification

```sh
pnpm run typecheck
pnpm --filter @workspace/manifest-runtime test
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/api-server run test:beta
pnpm --filter @workspace/api-server run test:hud
node artifacts/api-server/calendar-command-ui-test.mjs
node artifacts/api-server/semantic-hud-ui-test.mjs
pnpm --filter @workspace/api-server run test:device-client
node scripts/test-native-hub-build.mjs
PORT=5000 BASE_PATH=/ pnpm run build
```

Live provider tests are opt-in and may incur costs. Do not enable their flags
without approval. Fixture results do not prove actual Android audio capture,
Google writes, physical hardware or native rendering.

## Owner-paired native Manifest Hub

The API build also creates its credential-free native Hub package. No schema
mutation or Even upload runs during build/startup. Review
[NATIVE-HUB-PAIRING.md](NATIVE-HUB-PAIRING.md) for the additive schema, HTTPS service
origin, explicit owner/microphone consent, memory-only credentials, revocation,
Windows simulator commands and actual evidence limits. The full platform source
contains this builder; generated `.ehpk` files are delivered separately.

## Independent generated apps and official packages

Create or select an authorized app in Studio. In Publish, generate and download
its source ZIP and official `.ehpk`. This is different from the complete Manifest
platform source ZIP. In the exported app's own directory:

```sh
npm install
npm run build
npm run pack
npm run dev
# On a graphical host, load the URL printed above using the official simulator:
npx @evenrealities/evenhub-simulator http://localhost:5173
```

Use the exported README's actual printed port, configuration and SDK floor.
New exports include the universal image HUD and text fallback. Standalone
online AI needs an explicitly configured secure service; exports contain no
embedded provider or Calendar secrets. Offline manual functions remain separate
from online voice/Calendar services. Package success is not native or physical
device verification, beta testing or public approval.

## Evidence and limitations

- See `docs/SEMANTIC-HUD-AGENDA.md` for current interactive agenda behavior,
  the 180-pass verification report, and native/standalone boundaries.
- Windows image HUD, live timer updates and prior manual functions were confirmed
  by the owner. Latest cosmetic polish needs a separate native visual retest.
- No physical G2/R1 test is claimed. Local Replit graphical simulator limitations
  are documented in `docs/SIMULATOR-LOCAL-DEMO.md`.
- Hackathon video, final track/service evidence and actual submission require
  explicit owner verification. Earlier dated status files are historical.
- No app deployment is performed by preparing or publishing source.
