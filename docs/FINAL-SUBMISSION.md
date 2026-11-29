# Final Manifest submission freeze — November 29, 2026

Updated by the subsequently authorized [native Hub/pairing delivery](NATIVE-HUB-PAIRING.md).
The fallback remains preserved; native acceptance is separate from packing and
fixture verification. Use the latest accompanying scan/test report and checksum.

## Deadline and official requirements

Rechecked [official event details](https://dorahacks.io/hackathon/even-realities/detail)
and [track requirements](https://dorahacks.io/hackathon/even-realities/tracks).
Submit by **November 29, 23:59 Dubai (UTC+4) / 14:59 EST (UTC−5)**.
Use the absolute deadline, not the web page's cached relative countdown.

| Organizer requirement | Submission action |
| --- | --- |
| Public GitHub/GitLab repository with setup README | https://github.com/bobthebuilder1991/manifest — public source, MIT license, setup, limitations and tests included |
| Video up to 3 minutes, actual simulator or G2 | Owner records/uploads 1–3 minute real-day workflow; video is not supplied or submitted by this change |
| Description: problem, users, operation, track | Draft below; choose **AI Assistants & Work**, with Google Workspace Calendar as core integration |
| Build during Nov 23–29; disclose earlier work | README states checkout history starts Nov 27 and lists reused dependencies; owner must disclose any earlier project code |
| Team 1–4, one team per person; up to two projects | Owner verifies team/registration and submits through the event's Submit Build form |
| Respect service privacy; never commit secrets | Source-only delivery excludes credentials, OAuth data, databases, private records and raw recordings |
| Optional `.ehpk` | Generated apps and the new owner-paired Hub pack officially; Hub native acceptance remains open. Portable standalone Calendar OAuth remains unsupported. |
| Optional API feature requests | Up to five; not needed for a valid submission |

DoraHacks' public page explicitly marks repository link and demo video required.
The signed-in Build form and its exact extra fields were not accessible; complete
any required logo/cover, contact/team and video-link fields it presents. Do not
confuse hackathon submission with optional Even Hub store approval.

## Submission-safe product description

**Problem/users:** People doing real work need a small tool that matches their
workflow, rather than another fixed dashboard.

**Description:** Manifest turns informal requests into validated, editable apps
for Even G2. In the companion, a user creates and operates a persistent app,
reviews sensitive actions, and chooses what appears on the glasses HUD.
ConnectIQ connects the user's own Google Calendar for real event reads and
explicitly confirmed scheduling; Court Ledger demonstrates reusable stateful
controls, timers and saved history. Generated offline apps can export source and
an official package. Hosted integrations remain account-bound and online.

**Track:** AI Assistants & Work — Google Workspace Calendar.

**Even AI differentiator:** Manifest turns an informal request into a persistent,
editable, validated app for glasses, rather than only answering the request.
This is a product distinction, not a claim that Even's built-in product lacks
any particular capability.

## Frozen fallback and evidence

The founder explicitly reports the production ConnectIQ companion voice →
real Google Calendar confirmation/write → native Windows simulator HUD workflow
and Court Ledger working. This is user-confirmed evidence, not a fresh agent-run
native test. Preserve that demo and record it first. Agent verification makes no
real Calendar writes, changes no saved apps and does not publish production.

The earlier source snapshot is retained privately at
`generated-artifacts/hackathon-fallback/Manifest-fallback-source.zip`,
SHA-256 `c917d225a89e4651bfa25f120de8f8e48e197c44ba100d5a1274f8ff318b0e02`.
Its public source checkpoint is
`9fc66332721eb599df6c04d9fed768cc8f3574c8`.
It is a source checkpoint, not a backup of private app records or a production
rollback package. Final source is regenerated after this documentation freeze;
use the delivered SHA256SUMS and final commit reported with it.

## Calendar agenda and universal layout

Source includes typed Calendar events, opt-in split-screen agenda, selected time/
title/date/duration/status, chronological list, all-day handling, count/page
indicators, details with complete long titles, provider pagination and explicit
Close. Creation uses a centered verified-saved confirmation, never a model's
assertion of success. View agenda fetches authorized real data only on request.

Overlay gestures do not operate the underlying app; focus restores on close.
Calendar content expires after 60 seconds idle / five minutes absolute.
Charts/lists/profile/confirmation/dashboard templates use real structured values,
not app-name hardcoding. Local standalone views share the renderer; personal
Calendar credentials and service authorization are not inherited by exports.

Native verification of this **new agenda** remains open. The previously verified
HUD is the submission fallback. A live older “Show Calendar result” label alone
does not establish that the latest agenda is deployed.

Read-only production verification during this freeze: the public site returned
HTTP 200 and Publishing reported a successful public build. Its main JavaScript
file was `index-BH1H7v2u.js`; it contained the older Calendar-HUD button but lacked
the new agenda/pagination and Hub markers (`viewAgenda`, `nextPageToken`,
`Calendar unavailable`, and the Hub heading). The current public frontend is
therefore behind this source. No production backend version or signed-in session
was inferred from that static bundle check.

## Native Hub: implemented package/pairing, native acceptance open

Official organizer guidance explicitly says Google login does not work in the
WebView: use separate login or pairing. Official packaging requires local HTML,
declared network origins, microphone permissions, and no embedded secrets.
The installed SDK microphone adapter exists; it does not provide account login.

The hosted authenticated `/hub` route includes consent, recording status,
bounded PCM/WAV transcription, intent routing, clarification, review, private
create/save/launch/edit/switch, and package-preparation choices. An isolated
fixture proves component/controller sequencing, not real provider/native use.

The later authorized work adds a bundled native entrypoint, explicit network/
microphone permissions, five-minute owner-approved one-use pairing, one-hour
memory-only revocable credentials and an allowlisted cookie-free device API.
An additive device-link table is included; existing app data is unchanged.
Companion authentication/CORS remains intact; device cross-origin access is a
separate opaque-token-only namespace, not an unauthenticated shim.

Local official packing, real development pairing/security routes and browser
SDK/audio fixtures are verified separately from native installation, real
microphone capture and live provider creation. The new package requires manual
republish with its additive schema before using the production-backed service.
Keep the known-good demo as fallback until the owner's native acceptance passes.

## Verification and security

Fresh verification results are recorded in `SUBMISSION-VERIFICATION.json`.
Live-provider tests remain opt-in/skipped; fixtures and SDK payload tests do not
establish new LLM, Google, Windows simulator or physical G2 evidence.

The official CLI package test validates generated app manifests, source builds,
SDK event/export parity, icon assets and fresh `.ehpk` generation. Pack success
is **not** Even Hub namespace availability, beta acceptance, physical behavior or
store approval. `evenhub self-check` needs the owner's interactive login; no
developer credentials or public store upload are supplied.

Fresh dependency/static/privacy and source/archive secret scans are required
before the authorized non-force GitHub update. Do not scan or publish excluded
private caches as if they were delivery source. Security results are scoped to
the scanned revision/files, not a warranty or an inspection of production secrets.

## Owner's final actions

1. Record the real working demo now using HACKATHON-DEMO-WORKFLOW.md.
2. Verify the public source link and final source ZIP/checksum.
3. Complete the description/team/provenance and upload the ≤3 minute video.
4. Submit via the official event page before the deadline; retain confirmation.
5. Republish only if intentionally testing the new agenda after preserving the
   working footage. Manual republish and Windows commands are in the demo guide.

No hackathon submission, public Even Hub upload, production publish, real Calendar
write, data deletion or physical hardware test is performed by this freeze.
