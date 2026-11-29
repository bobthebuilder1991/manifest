import { getBlockValue, isVisible, queryCollection, type AppSpec, type Records } from "./index.ts";
import type { SemanticPresentation } from "./semantic-presentation.ts";

export type CalendarPresentationData = {
  kind: "agenda" | "eventCreated";
  events: { id: string; summary: string; start: string; end: string; allDay?: boolean; status?: string; location?: string; description?: string }[];
  timeZone: string;
  verifiedSaved?: boolean;
  nextPageToken?: string;
  timeMin?: string;
  timeMax?: string;
  query?: string;
};
export function calendarPresentationModel(data: CalendarPresentationData): SemanticPresentation {
  return {
    kind: data.kind === "eventCreated" ? "confirmation" : "agenda",
    title: data.kind === "eventCreated" ? "Meeting scheduled" : "Calendar",
    source: "Google Calendar", timeZone: data.timeZone,
    verifiedSaved: data.kind === "eventCreated" && data.verifiedSaved === true,
    events: data.events.map(e => ({
      id: e.id, title: e.summary, start: e.start, end: e.end,
      allDay: e.allDay ?? /^\d{4}-\d{2}-\d{2}$/.test(e.start),
      status: e.status, location: e.location, description: e.description,
    })),
    nextPageToken: data.nextPageToken,
    ...(data.timeMin && data.timeMax ? { range: { timeMin: data.timeMin, timeMax: data.timeMax, query: data.query } } : {}),
  };
}

/** Deterministic, read-only template choice. No app names or invented values. */
export function presentationForScreen(spec: AppSpec, records: Records, screenId: string, now = Date.now()): SemanticPresentation | undefined {
  const screen = spec.screens.find(s => s.id === screenId);
  if (!screen) return;
  const blocks = screen.blocks.filter(b => isVisible(b, records));
  const list = blocks.find(b => b.type === "collectionList");
  if (list?.collectionId) {
    const collection = spec.collections?.find(c => c.id === list.collectionId);
    if (!collection) return;
    const query = queryCollection(spec, records, list, now);
    const fields = collection.fields;
    const text = fields.find(f => f.type === "text" || f.type === "enum");
    const dates = fields.filter(f => f.type === "date" || f.type === "datetime");
    const start = dates.find(f => /^(start|starts_at|start_at|start_time|date)$/.test(f.key));
    const end = dates.find(f => /^(end|ends_at|end_at|end_time)$/.test(f.key));
    if (start && query.rows.every(r => typeof r[start.key] === "string")) {
      return { kind: "agenda", title: list.label, timeZone: spec.timeZone,
        events: query.rows.map(r => ({
          id: String(r.id), title: String(text ? r[text.key] ?? list.label : list.label),
          start: String(r[start.key]), ...(end && r[end.key] ? { end: String(r[end.key]) } : {}),
          allDay: start.type === "date",
        })) };
    }
    const items = query.rows.map(r => ({
      id: String(r.id), title: String(text ? r[text.key] ?? list.label : r.id),
      fields: fields.map(f => ({ label: f.label, value: String(r[f.key] ?? "") })),
    }));
    const numeric = fields.filter(f => f.type === "number");
    if (items.length === 1 && fields.length >= 2 && numeric.length <= 1) return {
      kind: "profile", title: items[0]!.title, fields: items[0]!.fields, items,
    };
    return { kind: "list", title: `${list.label}${query.pageCount > 1 ? ` · page ${query.page}/${query.pageCount}` : ""}`, items };
  }
  const checklist = blocks.find(b => b.type === "checklist");
  if (checklist) {
    const checked = getBlockValue(checklist, records, now, spec) as boolean[];
    return { kind: "checklist", title: checklist.label,
      items: (checklist.items ?? []).map((title, i) => ({ id: `${checklist.id}:${i}`, title, checked: checked[i] ?? false })) };
  }
  const metrics = blocks.filter(b => ["counter", "calculation", "aggregate"].includes(b.type)).flatMap(b => {
    try {
      const value = getBlockValue(b, records, now, spec);
      return typeof value === "number" && Number.isFinite(value) ? [{ label: b.label, value }] : [];
    } catch { return []; }
  });
  if (metrics.length) return { kind: metrics.length > 2 ? "analytics" : "dashboard", title: screen.title, metrics };
  return;
}
