# Security remediation verification — 2026-11-28

## Implemented

- Standard MIT LICENSE, copyright 2026 Todd Sheridan, per explicit owner instruction. No prior authoritative owner-name field existed; no independent legal ownership verification is claimed.
- Patched compatible postcss-selector-parser 6.1.5 override; regenerated pnpm lockfile and installed frozen lockfile.
- Calendar callback uses literal allowlisted success, denial and error destinations. No request/service data is interpolated into redirect URLs.
- HTTP regression exercises success/denial, hostile URL output, encoded paths, prototype property names and control characters.

## Executed checks

| Check | Actual result |
|---|---|
| Runtime | 37 passed, 0 failed |
| API/database/export integration | 15 passed, 0 failed, 4 opt-in live AI tests skipped |
| Beta policy | 3 passed, 0 failed |
| Backend audio | 5 passed, 0 failed, 1 opt-in live provider test skipped |
| Frontend SDK audio fixtures | 15 passed, 0 failed |
| Frontend local storage | 1 passed, 0 failed |
| Total automated tests above | 76 passed, 0 failed, 5 skipped |
| Workspace typecheck | Passed |
| Full build | Passed with PORT=5000 BASE_PATH=/; initial invocation without PORT failed at required Vite configuration |
| Isolated sanitized source install/build | Frozen-lockfile install and full production build passed |
| Production-mode loopback smoke | 4/4 passed: health/readiness 200, anonymous protected status/apps 401 |
| Official simulator build-only | Passed; no rendering/input tested |
| Three independent app sources | Fresh install/build/official pack passed; all three .ehpk files matched bundled bytes |
| pnpm audit | Zero vulnerabilities; 530 dependency entries reported |
| Replit dependency audit | Zero vulnerabilities at all severities |
| Replit SAST | Zero findings after literal redirect fix |
| Replit HoundDog | Zero findings |
| Gitleaks 8.26.0 final sanitized source | Zero findings; 1,233,912 bytes scanned with decoding depth 3 |
| Gitleaks recursively extracted submission files | Zero findings; 2,504,729 bytes scanned with decoding depth 3 |
| Gitleaks historical scan | One generic-api-key match in consent-policy documentation prose; manually confirmed not a credential; no suppression applied |

Dedicated scanner reports use full redaction. No secret values are reproduced. Reports containing no findings are empty JSON arrays; the historical false-positive report remains local rather than included as public history.

The final staged source is application code plus explicit uncommitted remediation/documentation changes over the local commit recorded in SOURCE-SNAPSHOT.json. It is not a Git history export. No live AI/transcription, Calendar authorization/write, public deployment, portal upload or submission was run. All tests use isolated test owners/apps, not saved demonstration data.

Build warnings remain for a large frontend chunk, sourcemap/annotation messages and an unapproved Clerk dependency build script; the builds succeeded. Simulator rendering and physical G2/R1 remain unverified. Calendar needs dedicated OAuth configuration. Track service integration and qualifying demo video remain unresolved.
