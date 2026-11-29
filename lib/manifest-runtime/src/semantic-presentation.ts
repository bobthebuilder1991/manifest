import { z } from "zod";

/** Presentation data is ephemeral. It is never a runtime action or a tool grant. */
export const PresentationEventSchema = z.object({
  id: z.string(), title: z.string(), start: z.string(), end: z.string().optional(),
  allDay: z.boolean().optional(), status: z.string().optional(),
  location: z.string().optional(), description: z.string().optional(),
});
export type PresentationEvent = z.infer<typeof PresentationEventSchema>;
export type SemanticPresentation = {
  kind: "agenda" | "confirmation" | "profile" | "list" | "checklist" | "dashboard" | "analytics";
  title: string;
  events?: PresentationEvent[];
  items?: { id: string; title: string; subtitle?: string; checked?: boolean; fields?: { label: string; value: string }[] }[];
  fields?: { label: string; value: string }[];
  metrics?: { label: string; value: number | string; unit?: string }[];
  message?: string;
  timeZone?: string;
  verifiedSaved?: boolean;
  nextPageToken?: string;
  range?: { timeMin: string; timeMax: string; query?: string };
  source?: string;
  selectedId?: string;
};
export type SemanticView = {
  presentation: SemanticPresentation;
  selected: number;
  event?: PresentationEvent;
  item?: NonNullable<SemanticPresentation["items"]>[number];
  mode: "main" | "details";
  detailPage: number;
  detailPages: number;
  detailLines: string[];
  action: "details" | "close" | "loadMore" | "viewAgenda";
  actionLabel: string;
  position: string;
  text: string;
};
/** Active navigation renews idle privacy; never extend the absolute five-minute cap. */
export function presentationExpired(opened: number, touched: number, now = Date.now()) {
  return now - touched >= 60000 || now - opened >= 300000;
}

export function presentationZone(zone?: string) {
  try { new Intl.DateTimeFormat("en", { timeZone: zone }).format(); return zone; }
  catch { return "UTC"; }
}
export function eventTime(event: PresentationEvent, zone?: string) {
  if (event.allDay || /^\d{4}-\d{2}-\d{2}$/.test(event.start)) return "All day";
  const time = Date.parse(event.start);
  return Number.isFinite(time) ? new Intl.DateTimeFormat("en", {
    hour: "numeric", minute: "2-digit", timeZone: presentationZone(zone),
  }).format(time) : "Time unavailable";
}
export function eventDate(event: PresentationEvent, zone?: string) {
  const allDay = event.allDay || /^\d{4}-\d{2}-\d{2}$/.test(event.start);
  const time = Date.parse(allDay ? `${event.start.slice(0, 10)}T12:00:00Z` : event.start);
  return Number.isFinite(time) ? new Intl.DateTimeFormat("en", {
    weekday: "short", month: "short", day: "numeric", year: "numeric",
    timeZone: allDay ? "UTC" : presentationZone(zone),
  }).format(time) : event.start;
}
export function eventDuration(event: PresentationEvent) {
  if (!event.end) return "";
  const minutes = (Date.parse(event.end) - Date.parse(event.start)) / 60000;
  if (!Number.isFinite(minutes) || minutes < 0) return "";
  if (event.allDay || /^\d{4}-\d{2}-\d{2}$/.test(event.start)) {
    const days = Math.round(minutes / 1440);
    return days > 1 ? `${days} days · end date exclusive` : "All day";
  }
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${Math.round(minutes % 60)}m` : ""}` : `${Math.round(minutes)} min`;
}
/** Full content, paginated instead of ellipsis. Code points, not UTF-16 halves. */
export function presentationLines(text: string, width = 26): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const chunks = Array.from(word);
      if (line && Array.from(line + " " + word).length > width) { lines.push(line); line = ""; }
      while (chunks.length > width) {
        if (line) { lines.push(line); line = ""; }
        lines.push(chunks.splice(0, width).join(""));
      }
      const rest = chunks.join("");
      line = line ? `${line} ${rest}` : rest;
    }
    if (line) lines.push(line);
  }
  return lines;
}
export function normalizePresentation(input: SemanticPresentation): SemanticPresentation {
  const output = structuredClone(input);
  if (output.events) {
    const unique = new Map<string, PresentationEvent>();
    for (const e of output.events) unique.set(e.id, PresentationEventSchema.parse(e));
    const allDay = (e: PresentationEvent) => e.allDay || /^\d{4}-\d{2}-\d{2}$/.test(e.start);
    const date = (e: PresentationEvent) => allDay(e) ? e.start.slice(0, 10)
      : Number.isFinite(Date.parse(e.start)) ? new Intl.DateTimeFormat("en-CA", {
        year:"numeric",month:"2-digit",day:"2-digit",timeZone:presentationZone(output.timeZone),
      }).format(Date.parse(e.start)) : e.start;
    output.events = [...unique.values()].sort((a, b) =>
      date(a).localeCompare(date(b)) || (allDay(a) !== allDay(b) ? allDay(a) ? -1 : 1
        : allDay(a) ? a.id.localeCompare(b.id) : Date.parse(a.start) - Date.parse(b.start) || a.id.localeCompare(b.id)));
  }
  return output;
}
export function createPresentationController(initial: SemanticPresentation) {
  let presentation = normalizePresentation(initial);
  let selected = Math.max(0, presentation.events?.findIndex(e => e.id === presentation.selectedId) ?? 0);
  let mode: "main" | "details" = "main", detailPage = 0;
  function count() {
    return presentation.kind === "confirmation" ? 3
      : (presentation.events?.length ?? presentation.items?.length ?? 1) + (presentation.nextPageToken ? 1 : 0) + 1;
  }
  function view(): SemanticView {
    const events = presentation.events ?? [], items = presentation.items ?? [];
    const n = presentation.events ? events.length : presentation.items ? items.length : 1;
    const event = events[Math.min(selected, Math.max(0, events.length - 1))];
    const item = items[Math.min(selected, Math.max(0, items.length - 1))];
    const action = presentation.kind === "confirmation"
      ? (["viewAgenda", "details", "close"] as const)[selected]!
      : selected === count() - 1 ? "close" : selected === n && presentation.nextPageToken ? "loadMore" : "details";
    const content = event ? [
      event.title, eventDate(event, presentation.timeZone), eventTime(event, presentation.timeZone),
      event.end ? `Ends: ${/^\d{4}-\d{2}-\d{2}$/.test(event.end) ? event.end : new Date(event.end).toLocaleString("en", { timeZone: presentationZone(presentation.timeZone) })}` : "",
      eventDuration(event), presentation.kind==="confirmation" ? presentation.verifiedSaved ? "Saved to Calendar (verified response)" : "Save not verified" : "",
      event.status ? `Status: ${event.status}` : "",
      presentation.timeZone ? `Timezone: ${presentation.timeZone}` : "",
      event.location ? `Location: ${event.location}` : "", event.description ?? "",
    ].filter(Boolean).join("\n") : [
      item?.title, item?.subtitle, presentation.message,
      ...(item?.fields ?? presentation.fields ?? []).map(f => `${f.label}: ${f.value}`),
      ...(presentation.metrics ?? []).map(m => `${m.label}: ${m.value}${m.unit ? ` ${m.unit}` : ""}`),
    ].filter(Boolean).join("\n");
    const allLines = presentationLines(content || "No details.");
    const detailPages = Math.max(1, Math.ceil(allLines.length / 6));
    detailPage = Math.min(detailPage, detailPages - 1);
    const detailLines = allLines.slice(detailPage * 6, (detailPage + 1) * 6);
    const position = `${Math.min(selected + 1, n)}/${n}${presentation.nextPageToken ? "+" : ""}`;
    const actionLabel = mode === "details" ? "Back to overview" : {
      close: "Close · return to app", loadMore: "Load next Calendar page",
      viewAgenda: "View agenda", details: n ? "Open details" : "Close · return to app",
    }[action];
    const text = mode === "details" ? [
      `DETAILS ${detailPage + 1}/${detailPages}`, ...detailLines, "Up/down: pages · Click: back",
    ].join("\n") : action === "close" ? `${presentation.title}\n${n===0?presentation.events?"No events in requested range.":"No matching records.":"Close selected"}\nClick: return to app`
      : action === "loadMore" ? `${presentation.title}\nMore events available\nClick: load next page\nUp: previous · Down: Close`
      : [presentation.title, event ? eventTime(event, presentation.timeZone) : item?.title ?? presentation.message,
          ...presentationLines(event?.title ?? item?.subtitle ?? "", 38).slice(0, 2),
          event ? eventDate(event, presentation.timeZone) : "",
          event ? [eventDuration(event),presentation.timeZone].filter(Boolean).join(" · ") : "",
          presentation.kind==="confirmation" ? presentation.verifiedSaved ? "Saved to Calendar" : "Save not verified" : "",
          `${position} · ${actionLabel}`, "Up/down: select · Click: open",
        ].filter(Boolean).join("\n");
    return { presentation, selected, event, item, mode, detailPage, detailPages, detailLines, action, actionLabel, position, text };
  }
  return {
    view,
    replace(next: SemanticPresentation, preserve = false) {
      const id = preserve ? view().event?.id : next.selectedId;
      presentation = normalizePresentation(next); mode = "main"; detailPage = 0;
      selected = Math.max(0, presentation.events?.findIndex(e => e.id === id) ?? 0);
    },
    gesture(gesture: "up" | "down" | "click" | "double"): "changed" | "close" | "loadMore" | "viewAgenda" | "hostDouble" {
      if (gesture === "double") return "hostDouble";
      if (gesture === "up" || gesture === "down") {
        const delta = gesture === "up" ? -1 : 1;
        if (mode === "details") detailPage = (detailPage + delta + view().detailPages) % view().detailPages;
        else selected = (selected + delta + count()) % count();
        return "changed";
      }
      if (mode === "details") { mode = "main"; detailPage = 0; return "changed"; }
      const current = view();
      if (current.action === "close" || (!current.event && !current.item && presentation.events?.length === 0)) return "close";
      if (current.action === "loadMore" || current.action === "viewAgenda") return current.action;
      mode = "details"; detailPage = 0; return "changed";
    },
  };
}
