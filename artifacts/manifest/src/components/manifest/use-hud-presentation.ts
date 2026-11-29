import { useEffect, useRef, useState, useCallback } from "react";
import { getAppCalendar } from "@workspace/api-client-react";
import {
  createPresentationController, calendarPresentationModel, renderSemanticPresentation,
  type SemanticPresentation, type HudGesture,
} from "@workspace/manifest-runtime";
import {presentationExpired} from "@workspace/manifest-runtime";
import { errMsg } from "@/lib/api";

/** Private foreground view. No persistent state or application action dispatch. */
export function useHudPresentation(appId?: string) {
  const controller = useRef<ReturnType<typeof createPresentationController> | null>(null);
  const [revision, redraw] = useState(0);
  const [error, setError] = useState("");
  const opened = useRef(0), touched = useRef(0), generation = useRef(0);
  const loading = useRef(false), request = useRef<AbortController | null>(null);
  const close = useCallback(() => {
    generation.current++; request.current?.abort(); request.current = null;
    controller.current = null; loading.current = false; setError(""); redraw(n => n + 1);
  }, []);
  const show = useCallback((presentation: SemanticPresentation | null) => {
    close();
    if (presentation) {
      controller.current = createPresentationController(presentation);
      opened.current = touched.current = Date.now(); redraw(n => n + 1);
    }
  }, [close]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (controller.current && presentationExpired(opened.current,touched.current)) close();
    }, 1000);
    const hidden = () => { if (document.visibilityState === "hidden") close(); };
    document.addEventListener("visibilitychange", hidden);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", hidden); request.current?.abort(); };
  }, [close]);
  useEffect(() => { close(); }, [appId, close]);

  async function load(more: boolean) {
    const current = controller.current;
    if (!current || loading.current) return;
    if (!appId) { setError("Personal Calendar is available only in a signed-in hosted app."); return; }
    const view = current.view(), model = view.presentation;
    if (model.source !== "Google Calendar") { setError("This view has no connected Calendar source."); return; }
    let range = model.range;
    if (!range) {
      const start = Date.parse(view.event?.start ?? "");
      if (!Number.isFinite(start)) { setError("No valid event date is available. Request an agenda for a date first."); return; }
      range = { timeMin: new Date(start - 86400000).toISOString(), timeMax: new Date(start + 7 * 86400000).toISOString() };
    }
    loading.current = true; setError(""); redraw(n => n + 1);
    const version = generation.current;
    const abort = new AbortController(); request.current = abort;
    try {
      const data = await getAppCalendar(appId, {
        ...range, ...(more && model.nextPageToken ? { pageToken: model.nextPageToken } : {}),
      }, { signal: abort.signal });
      if (generation.current !== version || controller.current !== current) return;
      const next = calendarPresentationModel({
        kind: "agenda", events: data.events, timeZone: model.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...range, ...(data.nextPageToken ? { nextPageToken: data.nextPageToken } : {}),
      });
      if (more) next.events = [...(model.events ?? []), ...(next.events ?? [])];
      next.selectedId = data.events[0]?.id;
      current.replace(next);
      touched.current = Date.now();
    } catch (e) {
      if (generation.current === version && !abort.signal.aborted) {
        const message=errMsg(e);setError(message);
        current.replace({kind:"list",title:"Calendar unavailable",items:[
          {id:"calendar-read-error",title:"Calendar read unavailable",subtitle:"Open details for recovery",fields:[{label:"Recovery",value:message}]},
        ]});
      }
    } finally {
      if (generation.current === version) { loading.current = false; redraw(n => n + 1); }
    }
  }
  function gesture(input: HudGesture): boolean {
    const current = controller.current;
    if (!current) return false;
    touched.current = Date.now();
    const effect = current.gesture(input);
    if (effect === "hostDouble") { close(); return false; }
    if (effect === "close") close();
    else if (effect === "viewAgenda" || effect === "loadMore") void load(effect === "loadMore");
    redraw(n => n + 1);
    return true;
  }
  const view = controller.current?.view();
  return {
    active: !!view, view, visual: view ? renderSemanticPresentation(view) : undefined,
    error, busy: loading.current, show, close, gesture, revision,
  };
}
