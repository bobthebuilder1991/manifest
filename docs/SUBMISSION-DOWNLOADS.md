# Final submission downloads

[GitHub release](https://github.com/bobthebuilder1991/manifest/releases/tag/hackathon-2026-11-29-calendar)

- [Complete sanitized source ZIP](https://github.com/bobthebuilder1991/manifest/releases/download/hackathon-2026-11-29-calendar/Manifest-source-code.zip)
- [Official Manifest Hub package](https://github.com/bobthebuilder1991/manifest/releases/download/hackathon-2026-11-29-calendar/Manifest-Hub.ehpk)
- [Checksums](https://github.com/bobthebuilder1991/manifest/releases/download/hackathon-2026-11-29-calendar/SHA256SUMS.txt)

This revision adds a persistent permission-driven Calendar screen. See
[Calendar navigation and native test steps](https://github.com/bobthebuilder1991/manifest/blob/main/docs/PERSISTENT-CALENDAR.md).
The earlier `hackathon-2026-11-29-final` release remains a separate fallback.
- App manifest, 24px icon and privacy notice are separate assets on the same release.

The release workflow is **manual only**. These are GitHub source/package
downloads, not a production app deployment, public Even Hub submission, private
beta upload or claim of native hardware acceptance. Preserve the existing
founder-confirmed ConnectIQ/Court Ledger demo as the fallback.

## Included source

The snapshot includes the local Hub entrypoint; owner-approved one-use pairing
backend/frontend; additive PostgreSQL device-link schema and reviewable SQL;
official SDK microphone adapter; HUD-first controller/navigation; Calendar
agenda and semantic renderer; package manifest/icon builder; tests; complete
README, setup, pairing, privacy, permissions and demo documentation.

It excludes environment credentials, OAuth/device tokens, live pairing codes,
databases, owner records/audio, developer login files, caches and private Git
history. Device authorization is issued only at runtime after companion
approval, never embedded in the package. Test-only synthetic examples are not
the owner's private app records.

## Reproduction and integrity

1. Download source and verify its entry in `SHA256SUMS.txt`.
2. Extract it, enter `manifest/`, install Node 24 and pnpm 10, and run
   `pnpm install --frozen-lockfile`.
3. Run `python3 scripts/test_release_source_zip.py`,
   `node scripts/test-native-hub-build.mjs`, and the regression commands in
   [SOURCE-SETUP.md](https://github.com/bobthebuilder1991/manifest/blob/main/docs/SOURCE-SETUP.md). Database/API tests require your own
   PostgreSQL schema; real provider tests remain explicit opt-in.
4. Build the native package with `node scripts/build-native-hub.mjs`.
5. Follow [NATIVE-HUB-PAIRING.md](https://github.com/bobthebuilder1991/manifest/blob/main/docs/NATIVE-HUB-PAIRING.md) for manual production
   publishing, additive-schema review, owner pairing and Windows simulator tests.

The release ZIP is reconstructed from the committed `SOURCE-FILES.sha256`,
preserving `SOURCE-SNAPSHOT.json`. It should exactly match the locally delivered
sanitized ZIP; the workflow does not substitute its own commit into provenance.
Public main is verified separately against every sanitized file.

The `.ehpk` is built afresh by the official CLI in a clean GitHub runner. Its
container stamp and CSS build context can change its checksum versus a workspace
build. Use the checksum of the **downloaded release asset**, not an earlier
workspace package checksum. Packaging success does not establish developer
namespace ownership, account self-check, microphone acoustics or G2/R1 behavior.
The source and native build inputs are secret-scanned before release publication.

## Remaining manual steps and limits

- The new production-backed Hub requires a manual Replit publish and review of
  the additive device-link table. Never reset/overwrite existing records.
- Actual native Windows end-to-end and physical microphone tests remain open.
  SDK/audio/provider fixtures are not hardware or live-provider evidence.
- Even developer account login/self-check and `com.manifest.hub` namespace
  validation remain owner actions. Change the public package ID config and
  rebuild if that namespace is not owned; never put credentials into it.
- Calendar OAuth/new grants use the companion. Writes retain explicit one-use
  confirmation. No events are created by this release job.
- Record/upload the real 1–3 minute workflow video and complete the hackathon
  portal before the deadline. See [FINAL-SUBMISSION.md](https://github.com/bobthebuilder1991/manifest/blob/main/docs/FINAL-SUBMISSION.md).
