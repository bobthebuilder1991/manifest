# Manifest

**Imagine it. Speak it. Wear it. Share it.**

Manifest is a phone companion for authoring structured, offline-capable web apps intended for Even Realities G2/R1. It uses conversational AI to draft a validated app definition, then exports standalone source and an official Even Hub `.ehpk` package. The runtime executes a constrained schema; it does not execute model-generated code.

## Hackathon project description

Manifest turns a plain-language work need into a small, glanceable app for Even Realities G2. Create and refine the app in a phone companion, keep app records separate from the definition, and export a standalone WebView plugin with the official Even SDK and CLI.

**Proposed track:** AI Assistants & Work. The authoring companion uses OpenAI for app generation, but the exported demo apps do not currently make a verified direct call to ChatGPT or another listed track service from the G2 runtime. Calendar access is implemented as owner-authorized companion OAuth, but live credentials are not configured. Confirm track fit and choose the core integration before submission.

## Current verification boundaries

- Official SDK `@evenrealities/even_hub_sdk` 0.0.16, CLI 0.2.0 and simulator 0.9.5 are installed. The official CLI has produced valid `.ehpk` packages.
- The official simulator builds the demo but this Replit environment fails to create the WebKit/EGL rendering surface. No simulator frame or input-driven change is claimed.
- No physical G2/R1 device test is claimed.
- The saved app library contains Court Ledger, ConnectIQ and Inventory Check. Inventory Check was added as a permission-free demo with two fictional sample items; the other two apps were not changed.
- ConnectIQ declares Calendar read/write permissions; those operations need the individual owner's Google OAuth setup and must not be represented as live in this demo.
- The complete pass/fail matrix and runnable judge workflow are in `docs/HACKATHON-SUBMISSION-READINESS.md` and `docs/HACKATHON-DEMO-WORKFLOW.md`.

## Run locally

Use Node.js 24 and pnpm 10. From the repository root:

```sh
pnpm install
pnpm run typecheck
pnpm --filter @workspace/manifest-runtime test
pnpm --filter @workspace/api-server test
pnpm --filter @workspace/api-server run test:beta
pnpm --filter @workspace/api-server run test:simulator:build
```

The full companion needs the project's configured database, Clerk authentication and OpenAI integration. In Replit, start the existing **API Server** and **Manifest web** workflows and open Preview. Do not add model or OAuth secrets to a public repository.

For a real simulator render attempt on a supported graphical Linux desktop:

```sh
pnpm --filter @workspace/api-server run test:simulator
```

See `docs/SIMULATOR-LOCAL-DEMO.md` before recording simulator evidence. A build-only result is not a simulator pass.

## License

Manifest is distributed under the MIT License. Copyright (c) 2026 Todd Sheridan. See [LICENSE](LICENSE).

## Submission status

The local Git history begins on November 27, 2026; it does not establish earlier project-code history. The dependency manifest identifies third-party libraries and Even packages. The official hackathon submission still needs a public GitHub/GitLab/Bitbucket URL, an actual simulator-or-device demo video no longer than three minutes, a confirmed track, team registration and submission through DoraHacks. No submission has been made.

## Official references

- [Heads Up: Even Realities Hackathon](https://dorahacks.io/hackathon/even-realities/detail)
- [Even Hub testing modes](https://hub.evenrealities.com/docs/test/)
- [Even Hub CLI builds](https://hub.evenrealities.com/docs/cli/builds)
- [Even Hub CLI apps](https://hub.evenrealities.com/docs/cli/apps)
- [Even Hub CLI overview](https://hub.evenrealities.com/docs/cli/index)
