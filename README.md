# Manifest

**Imagine it. Speak it. Wear it. Share it.**

The hosted `/hub` now adds an explicitly consented glasses-first workflow: native SDK push-to-talk, semantic routing, reviewed private create/edit/save/launch, app operation/switching and return to Hub. It reuses existing validated services and requires the official host and account setup; native microphone/locked-phone behavior is **not yet hardware-verified**. See [setup, exact gestures, fixture tests and limitations](docs/GLASSES-FIRST-HUB.md).

Manifest is a phone companion for authoring structured, offline-capable web apps intended for Even Realities G2/R1. It uses conversational AI to draft a validated app definition, then exports standalone source and an official Even Hub `.ehpk` package. The runtime executes a constrained schema; it does not execute model-generated code.

The current source includes opt-in interactive Calendar agendas, verified saved-event confirmations and shared semantic profile/list/checklist/dashboard/analytics views. Selection and fully paginated details stay separate from app mutations. See [current behavior, tests and native verification boundaries](docs/SEMANTIC-HUD-AGENDA.md).

## Hackathon project description

Manifest turns a plain-language work need into a small, glanceable app for Even Realities G2. Create and refine the app in a phone companion, keep app records separate from the definition, and export a standalone WebView plugin with the official Even SDK and CLI.

**Proposed track:** AI Assistants & Work. The authoring companion uses OpenAI for generation and natural-language operation. Personal Google Calendar OAuth, conversational event review and one-use confirmed writes are implemented in the companion. The owner has confirmed a personal connection and real event reads; this does not establish a new conversational write test or independent exported-app service evidence. Confirm the final track criteria and capture evidence before submission.

## Current verification boundaries

- Official SDK `@evenrealities/even_hub_sdk` 0.0.16, CLI 0.2.0 and simulator 0.9.5 are installed. The official CLI has produced valid `.ehpk` packages.
- The owner has confirmed scoring, timer controls, undo, saved history, restart persistence and image-based scoreboard/clock rendering with live timer updates in the official Windows simulator. These are user-observed results, not an agent-run native test. The latest cosmetic typography/icon polish still needs a Windows visual retest. Replit's graphical simulator surface remains unavailable.
- No physical G2/R1 device test is claimed.
- The owner's library contains demonstration apps including Court Ledger, ConnectIQ and Inventory Check. Private saved definitions and user records are intentionally absent from this source export. The checked-in Inventory Check example contains fictional sample data.
- Calendar operations require each person's own Google authorization, an app grant and explicit one-use confirmation for writes. A workspace connector is not a substitute. Standalone exports must not inherit hosted OAuth tokens or service secrets.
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

The full companion needs a PostgreSQL database, your own Clerk configuration and an OpenAI-compatible provider for live AI. The archive's `.env.example` has placeholders, not working credentials. Follow [complete source setup](docs/SOURCE-SETUP.md) for ports, same-origin routing, database review, export and safe test commands. In Replit, use the existing **API Server** and **Manifest web** workflows. Do not add secrets to a public repository.

For a real simulator render attempt on a supported graphical Linux desktop:

```sh
pnpm --filter @workspace/api-server run test:simulator
```

See `docs/SIMULATOR-LOCAL-DEMO.md` before recording simulator evidence. A build-only result is not a simulator pass.

## License

Manifest is distributed under the MIT License. Copyright (c) 2026 Todd Sheridan. See [LICENSE](LICENSE).

## Submission status

Public source repository: https://github.com/bobthebuilder1991/manifest . A sanitized snapshot is published separately from private workspace history; verify its commit before claiming it is current. The local history begins on November 27, 2026 and does not establish earlier code history. Earlier dated readiness reports remain historical evidence. Demo video, track/service evidence, team registration and DoraHacks submission remain owner actions unless separately verified. No physical G2/R1 test or completed submission is claimed.

## Official references

- [Heads Up: Even Realities Hackathon](https://dorahacks.io/hackathon/even-realities/detail)
- [Even Hub testing modes](https://hub.evenrealities.com/docs/test/)
- [Even Hub CLI builds](https://hub.evenrealities.com/docs/cli/builds)
- [Even Hub CLI apps](https://hub.evenrealities.com/docs/cli/apps)
- [Even Hub CLI overview](https://hub.evenrealities.com/docs/cli/index)
