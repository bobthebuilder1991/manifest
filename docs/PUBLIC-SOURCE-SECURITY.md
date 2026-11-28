# Public source preparation

## Ownership and license

The project owner explicitly approved MIT licensing and `Copyright (c) 2026 Todd Sheridan`. The standard license is in the root `LICENSE`, consistent with the existing package license field. The checkout previously had no authoritative owner-name field. This documents the owner's attribution, not independent legal verification. Git author names do not establish copyright ownership.

## Security changes

- Pinned the transitive `postcss-selector-parser` dependency to patched compatible version 6.1.5 through the pnpm override and regenerated the lockfile.
- Calendar OAuth callbacks now choose among three literal local destinations: `/settings?calendar=connected`, `/settings?calendar=denied`, and `/settings?calendar=error`. Request values and service output never become URL components.
- HTTP regression coverage checks normal success/denial plus hostile service results, URL-shaped strings, prototype property names and control characters.

## Publication boundary

The intended public repository is `bobthebuilder1991/manifest`. No repository was created or pushed. The GitHub CLI could not inspect it because no accessible GitHub connection is available. This is not evidence that the repository does not exist.

Use the new sanitized source ZIP rather than pushing the internal Replit history. It excludes `.git`, Replit metadata, agent memory, credentials, dependencies, caches and user records. Check the exact repository for existing content first; do not force-push or create a duplicate.

Gitleaks 8.26.0 was installed without a paid service. The historical scan reported one `generic-api-key` match in consent-policy prose in `docs/AUDIO-VERIFICATION.md`, not a credential. No finding was suppressed; the current prose was clarified to avoid the false positive. A clean scanner result is not proof that every possible secret format is absent.

The final submission bundle's `TEST-REPORT.md` records executed checks, results and remaining simulator, hardware and service-integration limitations.
