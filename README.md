# Manifest

**Imagine it. Speak it. Wear it. Share it.**

Manifest is a conversational wearable app creation platform for Even Realities G2/R1. Its phone companion lets people describe and refine structured, offline-capable wearable apps in everyday language without traditional coding. It uses conversational AI to draft a validated app definition, then exports standalone source and an official Even Hub `.ehpk` package. The runtime executes a constrained schema; it does not execute model-generated code.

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

## Hackathon submission status

The public MIT-licensed source is available at [github.com/bobthebuilder1991/manifest](https://github.com/bobthebuilder1991/manifest). Latest recorded engineering checks: 76 passed, 0 failed, 5 skipped. These are not physical-device or simulator-rendering results.

### Development disclosure

Available local Git history begins November 27, 2026, after the November 23 cutoff. This does not establish whether earlier project work existed; founder confirmation is pending. Third-party dependencies and official Even packages are identified in the dependency manifests.

### Judge demonstration

Follow [the judge workflow](docs/HACKATHON-DEMO-WORKFLOW.md) and [local simulator instructions](docs/SIMULATOR-LOCAL-DEMO.md). Describe an app, generate it, refine it conversationally, save and retrieve a record, then export a standalone `.ehpk`. Court Ledger and Inventory Check are example apps. ConnectIQ live Calendar authorization remains unverified.

The qualifying official simulator or G2 demonstration video (maximum three minutes) is pending. Browser previews and package builds are not evidence of actual simulator rendering or physical-device operation. No final video URL is available yet.

### Track and submission

AI Assistants & Work is the proposed track. OpenAI powers companion authoring; eligibility and any required direct wearable service interaction remain unconfirmed. Team registration and DoraHacks submission are unverified. See [submission readiness](docs/HACKATHON-SUBMISSION-READINESS.md) for technical evidence and limitations.

## Official references

- [Heads Up: Even Realities Hackathon](https://dorahacks.io/hackathon/even-realities/detail)
- [Even Hub testing modes](https://hub.evenrealities.com/docs/test/)
- [Even Hub CLI builds](https://hub.evenrealities.com/docs/cli/builds)
- [Even Hub CLI apps](https://hub.evenrealities.com/docs/cli/apps)
- [Even Hub CLI overview](https://hub.evenrealities.com/docs/cli/index)
