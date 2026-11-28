# Sanitized source export

This tree is a sanitized snapshot of the current Manifest source. It contains the tracked frontend, backend, shared API/runtime/database source, tests, Even Hub SDK integration, documentation, workspace lockfiles and the reusable Inventory Check definition. It deliberately has no Git metadata/history.

## Removed from this public-ready copy

Replit-only `.replit`, `.replitignore`, `replit.md`, private `.agents/` context, ignored generated outputs, build caches and dependency directories. No `.env` or production data is included. `.env.example` contains placeholders only. The current workspace/history remains unchanged.

## License and migrations

The owner approved MIT licensing and the attribution `Copyright (c) 2026 Todd Sheridan`. The standard MIT text is in `LICENSE`. The original checkout did not contain a separate owner-name field; this attribution follows the owner's explicit instruction. The source tree does not claim independent legal verification of ownership.

There is no committed SQL migration history or migration directory. The PostgreSQL schema is defined in `lib/db/src/schema/manifest.ts`; `lib/db/drizzle.config.ts` and `pnpm --filter @workspace/db run push` use Drizzle schema push. This export does not invent or claim a migration baseline. Use a disposable local database for setup and review schema changes before applying them elsewhere; do not use `push-force` on existing data.

## Local setup

Requirements: Node 24 (or Node 22.13+) and pnpm 10. From this directory:

```sh
pnpm install
cp .env.example .env
# Edit .env with your own local PostgreSQL, Clerk and optional provider settings.
set -a
. ./.env
set +a
pnpm --filter @workspace/db run push
pnpm run typecheck
pnpm --filter @workspace/manifest-runtime test
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/api-server run test:beta
pnpm --filter @workspace/api-server run test:simulator:build
PORT=5000 BASE_PATH=/ pnpm run build
```

For local services, start the API and web companion in separate terminals using `PORT=3000 pnpm --filter @workspace/api-server run dev` and `PORT=5173 BASE_PATH=/ pnpm --filter @workspace/manifest run dev`. Live AI tests are opt-in and can incur provider usage; do not set `RUN_LIVE_INTEGRATION_TESTS=1` unless approved. Calendar is not live until a dedicated OAuth client and encryption key are configured, and each user separately authorizes their own Google account.

For standalone app export, open the app's Publish panel and download Source and `.ehpk`. The included independent app bundles document `npm install`, `npm run build`, `npm run pack`. For the official GUI simulator, use the included submission bundle's `demo.sh simulator <app>` on a graphical host; a successful build alone is not simulator evidence.

## GitHub preparation (not published)

No public GitHub remote is configured. This archive is a clean source tree, not a `.git` history export. The intended destination is `bobthebuilder1991/manifest`. This archive is not published. Before pushing, check the exact destination and do not overwrite or create a duplicate:

```sh
gh repo view bobthebuilder1991/manifest --json nameWithOwner,url
# If it exists, inspect it and clone/reconcile it; do not force-push.
# If it does not exist, create it through GitHub only after the owner confirms.
unzip Manifest-source-code.zip -d manifest-source
cd manifest-source
git init -b main
git add -A
git diff --cached --check
git status --short
git commit -m "Initial sanitized Manifest source with MIT license"
git remote add origin https://github.com/bobthebuilder1991/manifest.git
git push -u origin main
```

No repository was created or pushed. This creates a new, sanitized history only if the exact destination is confirmed empty and available. The internal Replit history was scanned separately and is not included in the archive.
