import { test } from "node:test";
import assert from "node:assert/strict";
import { createPresentationController } from "./semantic-presentation.ts";
import { renderSemanticPresentation } from "./semantic-visual.ts";

const agenda = { kind: "agenda" as const, title: "Today", timeZone: "Europe/Berlin", nextPageToken: "t", events: [
  { id: "a", title: "Design <review> & sync", start: "2026-03-02T09:00:00Z", end: "2026-03-02T10:30:00Z", status: "confirmed" },
  { id: "b", title: "Offsite", start: "2026-03-03", end: "2026-03-05", allDay: true },
] };

test("agenda renders selected event, escaped, with actions", () => {
  const c = createPresentationController(agenda);
  const v = renderSemanticPresentation(c.view());
  assert.equal(v.width, 576); assert.equal(v.height, 288);
  assert.match(v.svg, /Design &lt;review&gt; &amp; sync/);
  assert.match(v.svg, /Load more/); assert.match(v.svg, /Close/);
  c.gesture("down"); c.gesture("down");
  assert.match(renderSemanticPresentation(c.view()).svg, /Load next Calendar page/);
});

test("details draw every line verbatim", () => {
  const c = createPresentationController({ ...agenda, events: [{ ...agenda.events[0]!, description: "会議室の予約を確認してください。".repeat(6) }] });
  c.gesture("click");
  const view = c.view(), v = renderSemanticPresentation(view);
  for (const l of view.detailLines) assert.ok(v.svg.includes(l.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")), l);
  assert.match(v.svg, /Page 1\//);
});

test("saved only when verified", () => {
  const base = { kind: "confirmation" as const, title: "Event", events: [agenda.events[0]!] };
  assert.doesNotMatch(renderSemanticPresentation(createPresentationController(base).view()).svg, /Saved/);
  assert.match(renderSemanticPresentation(createPresentationController({ ...base, verifiedSaved: true }).view()).svg, /Saved to Calendar/);
});

const view = (presentation: any) => createPresentationController(presentation).view();
test("analytics bars only for same-unit finite nonnegative numbers", () => {
  const ok = renderSemanticPresentation(view({ kind: "analytics", title: "Hours", metrics: [{ label: "Focus", value: 12.5, unit: "h" }, { label: "Meetings", value: 4, unit: "h" }] }));
  assert.equal(ok.layout, "analytics+bars");
  for (const metrics of [
    [{ label: "A", value: 3, unit: "h" }, { label: "B", value: 2, unit: "km" }],
    [{ label: "A", value: "3", unit: "h" }, { label: "B", value: 2, unit: "h" }],
    [{ label: "A", value: -1, unit: "h" }, { label: "B", value: 2, unit: "h" }],
    [{ label: "A", value: 3 }, { label: "B", value: 2 }],
    [{ label: "A", value: 3, unit: "h" }],
  ]) assert.equal(renderSemanticPresentation(view({ kind: "analytics", title: "X", metrics })).layout, "analytics");
});

test("error message as list item details shows all lines", () => {
  const c = createPresentationController({ kind: "list", title: "Errors", items: [{ id: "e", title: "Calendar request failed", subtitle: "Network <timeout> after 30s & retry suggested by the native host layer" }] });
  c.gesture("click");
  const v = c.view(), svg = renderSemanticPresentation(v).svg;
  for (const l of v.detailLines) assert.ok(svg.includes(l.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")));
  assert.ok(v.detailLines.every(l => Array.from(l).length <= 26));
});
