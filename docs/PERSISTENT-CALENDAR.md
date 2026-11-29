# Persistent connected Calendar

Calendar is a normal HUD destination for every hosted app whose owner has granted
`calendar.read`, including existing saved definitions. No generation, conversational
command, record rewrite, schema migration or extra read confirmation is required.
The capability is projected at runtime: saved screen IDs and records are unchanged.
OAuth connection alone is not a per-app grant.

## Exact user steps after manually republishing

1. Open Settings and confirm your own Google Calendar is connected.
2. Open ConnectIQ (or any saved app). In the companion Calendar tab, enable
   Calendar read once if it is not already granted. Do not grant write for browsing.
3. Studio: select **Calendar** alongside the app's existing screen buttons, then
   Connect glasses if necessary. Native Manifest Hub: launch the app, open the
   official Menu → **App screens** → **Calendar**. Studio's official Menu also
   exposes Calendar directly, or through **More screens** when shortcuts overflow.
4. Selecting Calendar opts into showing private Calendar data on the HUD and
   automatically reads the owner's primary Google Calendar. No AI prompt.
5. Up/down selects chronological events, then **Load next Calendar page**, then
   Close. Click opens full details; up/down in details paginates the entire title,
   dates, timezone, location and description. Click returns to the agenda.
6. Select Close and click to return to the app's first screen. A host-classified
   double press keeps existing back/exit semantics; it is not two clicks.
7. Re-enter Calendar to fetch again. Studio also has Refresh and Back buttons.
   Successful companion Calendar writes invalidate an active connected screen;
   native command writes return through their existing confirmation/result flow,
   and the next Calendar entry fetches again.

The range is today through the following 366 days, with Google pagination (50
events per request). It is not an unbounded historical calendar. All-day dates
retain their civil date; timed events use the device's displayed timezone.

## Freshness, privacy and recovery

- Shows loading before data arrives; empty means a successful read with no events.
- Displays the last successful read time, not a continuously live claim.
- Failed refreshes clear prior events. API owner/grant/OAuth checks are unchanged.
  Reconnect or grant access on the companion, then retry/re-enter.
- Events are memory-only. Leaving, switching apps or ending the session clears
  them; stale responses cannot restore a dismissed view or cross app boundaries.
- A snapshot clears after 60 seconds idle or five minutes total. Active navigation
  renews idle time, not the absolute cap. Its read time remains visible; it is not
  a continuously live feed. Click to fetch current data again after expiry.
  Reentry always refreshes; focus changes do not refetch.
- Ordinary agenda gestures never dispatch record mutations to underlying screens.
- No Calendar write was performed for this change. Writes still require exact,
  one-use confirmation and are never retried implicitly.

## Standalone boundary

The source export includes the same capability projection, agenda lifecycle and
SDK navigation. A separately exported standalone app does **not** inherit the
owner's hosted OAuth session or device bearer credentials. Until an owner supplies
an authenticated Calendar service adapter, its Calendar screen explicitly explains
that it needs the authenticated Manifest Hub and is unavailable offline. Use the
installable Manifest Hub `.ehpk` with pairing for the connected demo. No secrets,
OAuth tokens or events are embedded in either package.

## Verification boundaries

Automated tests use disposable definitions, synthetic Calendar responses and real
shared controllers. They verify grants, non-destructive legacy projection,
navigation, overflow, pagination, long details, timezone/all-day, errors, retry,
expiry, cancellation and isolation. They are not fresh Google provider, Windows
simulator, physical glasses or acoustic microphone evidence. Perform the native
steps above after deployment. Production is never automatically published.
