# Rapid input, native exit and generic timer controls

## Evidence and diagnosis

The owner confirmed scoring, timer start/pause/resume, Undo, saved game history
and restart persistence in the official Windows simulator. This is real
user-reported simulator evidence, not a physical G2/R1 test.

The later Windows trace at 18:19:45 (owner-local timestamp, timezone unknown)
showed a click during a pending save, double-click, native shutdown, then an
attempt to update nonexistent display container 2 and loss of active capture.

The application had three relevant defects:

1. The busy guard discarded additional single clicks instead of queuing them.
2. A root double-click could request shutdown before an accepted save finished.
3. Successful shutdown left the session looking usable, so late save completions
   and timer renders could still enqueue HUD updates.

The working single-click decoder was not changed.

## Official exit contract

Checked against https://hub.evenrealities.com/docs/build/page-lifecycle and the
installed SDK 0.0.16. On the root page, SDK mode **1** requests the **system**
exit-confirmation dialog. The documentation explicitly forbids replacing it
with a custom app confirmation or using silent mode 0 at root.

The real SDK serializes this as:

```json
{"method":"shutDownPageContainer","data":{"exitMode":1}}
```

Internal-screen double presses return to the app's home screen without calling
shutdown. A root double press retains mode 1. If native firmware/simulator
classifies fast physical presses as a double press, Manifest must not turn that
event back into two scoring actions. The app cannot promise that every host
visually implements the requested confirmation identically.

## Implemented behavior

- Up to **32 pending app actions**, processed in order, with one action ID per
  accepted input. Overflow is visibly rejected, not silently ignored.
- Each click retains its selected control/screen. Later navigation cannot
  retarget a previously accepted click.
- Timer toggles resolve against committed state: queued clicks can correctly
  Start, Pause, then Resume rather than submitting three stale Start actions.
- Form saves retain their accepted draft values. Identical overlapping pending
  saves are rejected visibly; distinct new drafts are preserved.
- Root exit blocks new actions and waits for accepted writes to settle before
  requesting the official system confirmation. Failed writes remain reported;
  they are not automatically retried.
- Capture exit invalidates queued HUD frames immediately, serializes the native
  exit behind any already-in-flight native update, and retires the subscription.
- Native system/abnormal exit notifications also retire the session. A system
  exit notification arriving before its RPC response is not misreported as an
  ordinary failed exit.
- Studio exposes Reconnect and prevents connection replacement during pending
  controller work. Successful registration re-sends the current committed view.
- Standalone export shares these controllers/lifecycle rules and reconnects
  without discarding local records.
- Browser-only preview does not pretend to shut down a native host or lock
  preview controls when no native session exists.

After a system-confirmation request, capture is conservatively retired. If a
host keeps the app open because the user cancels its dialog, use Reconnect.
We do not invent a cancellation event or rebuild automatically over native UI.

## Generic timer reset and display

Every timer has Start/Pause/Resume/Finished state labels and a separate Reset
target, without changing saved app definitions or identifiers.

Reset restores **that timer's configured duration and stops it**. It does not
clear scores, counters, collections or history. Undo remains available.

- Glasses: select Reset; first click shows duration/stop confirmation. A second
  **separate single press within five seconds** confirms. Navigation cancels
  confirmation; expiry re-arms rather than resetting.
- Companion: Reset is a visible text button with a confirmation dialog.
- Finished timers require Reset before starting again.
- New timer transitions retain `hasStarted` state so pausing immediately after
  Start can still display Resume. Legacy states fall back to their remaining
  duration; no database migration or bulk record rewrite is required.

The HUD includes screen position, selected-control position, the next control
when space permits, and Click/Up/Down/Double help. Selected values are prioritized.
Display text is bounded to **nine lines, 44 characters per line** inside existing
576×288 containers. This is a tested text envelope, not a measured guarantee for
every native font or Unicode glyph; visual readability still needs native QA.

## Actual verification for this repair

| Suite | Final result |
| --- | --- |
| Shared runtime and capture lifecycle | 69 passed |
| SDK transport and standalone export | 4 passed |
| Authenticated API/database | 16 passed, 4 live-model cases skipped |
| Existing audio fixtures | 15 passed |
| Existing local storage | 1 passed |
| **Total** | **105 passed, 0 failed, 4 skipped** |
| Workspace typecheck; frontend/backend production builds | Passed |

The SDK test extracts and executes the shipped simulator 0.9.5 JavaScript with
the real SDK, injects three source-only clicks followed by a double press while
the first write is held, verifies all three counter changes persist, verifies
mode 1, and rejects post-shutdown native writes.

Capture tests cover in-flight update draining, stale-frame invalidation,
unsubscribe/reconnect, and host-originated exit. Other regressions cover queue
overflow, action IDs, retained targets, distinct/duplicate drafts, timer toggle
bursts, reset arming/confirmation/expiry/navigation cancellation, Undo and bounds.

The fresh exported app test compiles and officially packs the source, executes
the actual exported script in a DOM/SDK host fixture, and verifies:

- Timer Resume and Reset/Start labels and reset-without-start behavior.
- A held native save plus three single clicks then double press: all increments
  saved exactly once, exit delayed until completion, no writes into the dead page.
- Reconnect, another click, and restart persistence.
- Existing Save, Undo, navigation, capture registration and local data behavior.

Latest fixture outputs:

```text
generated-artifacts/manifest/1286121653c6d0e0f6c23869efac0ac9/app.ehpk
generated-artifacts/manifest/1286121653c6d0e0f6c23869efac0ac9/source.zip
```

These are fictional test-app outputs, not exports of private Court Ledger data.
Old downloaded packages are unchanged; export again after republishing for the
new runtime.

## Remaining limits and exact Windows retest

No automatic publication, owner-record mutation, schema migration, limit
increase or paid model call was performed. The latest native changes have not
been retested on the owner's Windows machine. Native GUI automation here remains
blocked by the previously recorded EGL/WebView failure; transport replay and DOM
fixtures are not native rendering/physical evidence.

1. Republish the current workspace; restart the Windows simulator and sign in.
2. Prefer a test copy of Court Ledger. Connect, note score, clear Safe input trace.
3. Send distinct single clicks; confirm the final score equals accepted clicks.
   Copy the trace before refreshing. If the host emits `double`, expect native
   home/system-exit semantics, not another score increment.
4. With a save pending, issue a double press. At root, expect system mode-1 exit
   request after accepted writes finish. On inner screens, expect Home only.
5. Reopen if the host closes the app; otherwise use Reconnect. Verify score
   persistence and another successful click with active capture.
6. On the timer screen, check Start → Pause → Resume. Select Reset and make two
   separated single presses within five seconds. Confirm configured duration,
   stopped clock, unchanged scores/history, and Undo.
7. Inspect compact text on the actual 576×288 display; share the safe trace and
   simulator version if any native behavior differs.

An external OS/app kill can preempt JavaScript before pending work finishes.
Only acknowledged writes are confirmed saved; do not exit while saving when
preservation is critical. There is no claim of physical G2/R1 verification.
