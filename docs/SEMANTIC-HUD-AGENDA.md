# Interactive Calendar and universal semantic HUD — 2026-11-29

## What changed

Calendar command execution now returns typed event data separately from its prose
answer. It includes real provider IDs, titles, start/end, all-day/status and
optional location/description, timezone, range and next-page token. A successful
write produces a centered **verified saved** confirmation only after the existing
one-use Google confirmation succeeds. No model-written success message can
manufacture that flag.

After an explicit **Show Calendar result on glasses**, a read result opens a
576×288 agenda with an approximately 60/40 split. The left shows the selected
event's time, title, date, duration and actual status; the right shows a scrolling
chronological agenda, selection highlight, counts and timezone. Civil all-day
dates are not shifted through the server timezone.

- Up/down selects events and the explicit Load more / Close actions.
- Click opens full details; up/down pages through every title/metadata character.
- Click in details returns to the overview. Close returns to the app's unchanged
  focus. Ordinary overlay gestures never dispatch an application mutation.
- Double click is handed to the existing host back/exit behavior, not reinterpreted
  as two clicks. Existing host menus/capture ownership are retained.
- The native-text fallback uses the same controller and paginated details; it
  does not advertise inaccessible omitted lines.

The creation confirmation offers View agenda / details / Close via up/down.
**View agenda** performs a fresh, owner-scoped Calendar GET only on that explicit
action. It requires `calendar.read` in addition to the write grant used to create.
Later provider pages retain the same range/query, are merged by stable ID and
sorted; events are not fabricated, duplicated or written again. A denied read
shows a recoverable details page, not a workspace-access fallback.

## Privacy and lifecycle

All Calendar display stays opt-in and in foreground memory. It is not copied into
app records, exported credentials or general model context. Idle timeout is
60 seconds; active navigation renews idle time but cannot extend the five-minute
absolute cap. New commands, app/screen/definition changes, hide/close, page
visibility loss and reported native disconnection clear the view. Late async
reads cannot reopen a closed view. Clearing a physical screen after loss of the
transport remains host-dependent and must be checked natively.

## Universal templates and export

The shared typed presentation engine supports agenda, confirmation, profile,
list, checklist, dashboard and analytics. **Explore this screen's data** selects
a view deterministically from existing structured fields/blocks/values, never app
names, without editing the definition or records. Collection exploration reflects
the currently queried app page; the app's existing query controls still select
other collection pages. Calendar provider pagination is separate and reaches all
returned provider pages.

Charts use actual finite, nonnegative numeric values with an explicit common
unit; otherwise metrics remain metrics. No trends or example values are invented.
The shared renderer/controller/adapters are copied into independent source and
official packages; their ordinary input and focus restoration are covered by the
export test. Standalone local app data uses these same views. Hosted personal
Calendar OAuth is **not** embedded or silently inherited by independent exports;
that service integration still requires a separately authorized secure backend.

## Fresh evidence

| Check | Result |
| --- | --- |
| Shared runtime and semantic templates | 133 passed |
| Backend integration (mock Google, disposable users/apps) | 26 passed, 5 live tests skipped |
| Official SDK / fresh standalone / official package | 9 passed |
| Calendar review React DOM fixtures | 4 passed |
| Semantic HUD React DOM fixtures | 5 passed |
| Beta policy | 3 passed |
| Full workspace typecheck and production build | Passed |

**180 passed, 0 failed, 5 skipped.** Tests cover 0/1/3/67 events, all-day dates,
timezone ordering, complete long Unicode titles, creation confirmation, provider
pagination, denied reads, late responses, idle/absolute privacy, page hiding,
timer cleanup, unchanged underlying records/focus and host double-click handoff.
The DOM harness uses Node's official `--test-force-exit` for bundled React/DOM
resources, after asserting that all hook-owned intervals were cleaned up.

Thirteen synthetic layouts were rendered; browser Canvas produced four correctly
bounded 288×144 PNG tiles with 16 grayscale levels. These are browser/fixture
results, not native SDK delivery or actual Google writes.

## Republish and native retest

This change does not publish an app or GitHub update automatically.

1. Republish the updated frontend **and API** together in Replit, then reload the
   hosted page used by the official Windows simulator.
2. Open the same hosted app/session and Connect Even G2.
3. Verify personal Calendar connection and explicit app `calendar.read` grant.
4. Request a read for the desired date; Review command → Confirm and run →
   Show Calendar result on glasses. This creates no event.
5. Test up/down selection, click details, all detail pages, click back, and Close.
   Check that the underlying app's score/records/focus did not change.
6. Check zero/one/many/all-day cases, provider Load more, idle clearing, active
   navigation and host Menu/back/exit. Check text fallback when images are denied.
7. Test a saved-event confirmation only after a deliberately authorized real
   creation; do not recreate an existing event just to obtain a confirmation.

Latest native agenda/confirmation, real Calendar write→HUD, Android interaction
and physical G2/R1 remain unverified by the agent. The owner's previously
confirmed scoreboard/clock rendering does not establish this new view's native
pass. No event was created in the owner's Google account during this work.
