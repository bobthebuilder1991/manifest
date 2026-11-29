import { AppSpecSchema, type AppSpec } from "./index.ts";
import { calendarPresentationModel, type CalendarPresentationData } from "./semantic-adapter.ts";
import { createPresentationController, presentationExpired, type SemanticPresentation } from "./semantic-presentation.ts";
import type { HudGesture } from "./hud-interaction.ts";

/** Ephemeral capability projection, NOT a saved-definition or record migration. */
export function connectedScreens(spec: AppSpec, grants: readonly string[]) {
  if (!grants.includes("calendar.read")) return { spec, calendarScreenId: undefined };
  const ids = new Set([...spec.screens.flatMap(s => [s.id, ...s.blocks.map(b => b.id)]),
    ...(spec.collections??[]).map(c=>c.id)]);
  let id = "manifest_connected_calendar", suffix = 1;
  while (ids.has(id) || ids.has(`${id}_info`)) id = `manifest_calendar_${suffix++}`;
  return {
    spec: { ...spec, screens: [...spec.screens, {
      id, title: "Calendar", blocks: [{ id: `${id}_info`, type: "text" as const,
        label: "Google Calendar", text: "Select Calendar to read your authorized upcoming agenda. Back returns to your app." }],
    }] },
    calendarScreenId: id,
  };
}

/** Keep saved specs limited to 16 screens; permit only our exact 17th runtime
 * projection in display adapters, never in authoring or backend validation. */
export function displaySpec(value: unknown): AppSpec {
  const parsed=AppSpecSchema.safeParse(value);
  if(parsed.success)return parsed.data;
  if(value&&typeof value==="object"&&"screens" in value&&Array.isArray(value.screens)&&value.screens.length===17){
    const base=AppSpecSchema.parse({...value,screens:value.screens.slice(0,16)});
    const projected=connectedScreens(base,["calendar.read"]).spec;
    if(JSON.stringify(value)===JSON.stringify(projected))return projected;
  }
  throw parsed.error;
}

export type CalendarReadRange = { timeMin: string; timeMax: string; pageToken?: string };
export type ConnectedCalendarRead = (appId: string, range: CalendarReadRange, signal: AbortSignal) =>
  Promise<{ events: CalendarPresentationData["events"]; nextPageToken?: string }>;

/** Shared authenticated read lifecycle for Studio, native Hub and configured exports.
 * No AI, writes, persisted events, credentials or cross-app cache. */
export function createConnectedCalendar(options: {
  read?: ConnectedCalendarRead;
  changed: () => void;
  now?: () => number;
  timeZone?: () => string;
}) {
  const now = options.now ?? Date.now;
  let key: string | undefined, generation = 0, busy = false, fetched = 0, opened = 0, touched = 0;
  let range: CalendarReadRange, controller: ReturnType<typeof createPresentationController> | undefined;
  let request: AbortController | undefined, error = "", agenda: SemanticPresentation | undefined;
  function status(title: string, message: string) {
    controller = createPresentationController({ kind: "list", title,
      items: [{ id: "calendar_status", title: message, subtitle: "Click to retry · Double press: back" }] });
  }
  function leave(notify = true) {
    generation++; request?.abort(); request = undefined;
    key = undefined; controller = undefined; agenda = undefined; error = ""; fetched = opened = touched = 0; busy = false;
    if (notify) options.changed();
  }
  function expire() {
    if (key && fetched && presentationExpired(opened,touched,now())) {
      generation++; request?.abort(); request = undefined; fetched = 0; busy = false; agenda = undefined;
      status("Calendar · refresh needed", "Agenda cleared for privacy. Click to fetch current events.");
    }
  }
  async function load(more = false) {
    if (!key || busy) return;
    const appId = key, version = ++generation, previous = more ? agenda : undefined;
    request?.abort(); const abort = new AbortController(); request = abort;
    busy = true; error = ""; agenda = undefined;
    status("Calendar · loading", "Reading your authorized Google Calendar…"); options.changed();
    const timeout = setTimeout(() => abort.abort(), 30_000);
    try {
      if (!options.read) throw Error("Calendar needs the authenticated Manifest Hub or a configured secure Calendar service. It is unavailable offline.");
      const data = await options.read(appId, { ...range,
        ...(more && previous?.nextPageToken ? { pageToken: previous.nextPageToken } : {}) }, abort.signal);
      if (version !== generation || appId !== key) return;
      if (abort.signal.aborted) throw Error("Calendar read timed out. Click to retry.");
      const model = calendarPresentationModel({ kind: "agenda", events: data.events,
        timeZone: options.timeZone?.() ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...range, nextPageToken: data.nextPageToken });
      if (previous) {
        const events = new Map([...(previous.events ?? []), ...(model.events ?? [])].map(e => [e.id, e]));
        model.events = [...events.values()];
      } else fetched = opened = touched = now();
      if(previous)model.selectedId = data.events[0]?.id;
      model.title = `Calendar · updated ${new Date(fetched).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
      agenda = model; controller = createPresentationController(model); expire();
    } catch (e) {
      if (version !== generation || appId !== key) return;
      fetched = 0; agenda = undefined;
      error = abort.signal.aborted ? "Calendar read timed out. Click to retry."
        : e instanceof Error ? e.message : "Calendar read failed.";
      status("Calendar unavailable", `${error} Reconnect your account or check this app’s Calendar access in the companion. Click to retry.`);
    } finally {
      clearTimeout(timeout);
      if (version === generation) { busy = false; request = undefined; options.changed(); }
    }
  }
  return {
    get key() { return key; },
    get busy() { return busy; },
    get error() { return error; },
    enter(appId: string) {
      if (key === appId) return;
      leave(false); key = appId;
      // Civil midnight in this client device's timezone, not the API server's.
      const start = new Date(now()); start.setHours(0, 0, 0, 0);
      range = { timeMin: start.toISOString(), timeMax: new Date(start.getTime() + 366 * 86400000).toISOString() };
      void load();
    },
    leave,
    refresh() { if (key) { busy = false; void load(); } },
    view() {
      expire();
      const view=controller?.view();
      return view&&!agenda?{...view,actionLabel:busy?"Loading Calendar…":"Retry Calendar"}:view;
    },
    gesture(input: HudGesture): "handled" | "close" | "hostDouble" | undefined {
      if (!key) return;
      expire();
      touched = now();
      if (input === "double") { leave(); return "hostDouble"; }
      if (busy) return "handled";
      if (!agenda) { if (input === "click") void load(); return "handled"; }
      const effect = controller!.gesture(input);
      if (effect === "close") { leave(); return "close"; }
      if (effect === "loadMore") void load(true);
      options.changed(); return "handled";
    },
  };
}
