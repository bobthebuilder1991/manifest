import type { HudVisual } from "./hud-visual.ts";
import { eventTime, eventDate, eventDuration, type SemanticView, type PresentationEvent } from "./semantic-presentation.ts";

/* Calm 576x288 scenes for semantic presentations. Same green ladder, font and frame rhythm as hud-visual.ts. */
const W = 576, H = 288, PAD = 22, TOP = 52, RAIL = 240;
const INK = { hi: "#83F6A3", mid: "#6FD08A", lo: "#3F8A55", faint: "#1F4A2C" };
const FONT = "'Segoe UI Variable Text','Segoe UI',system-ui,-apple-system,'Helvetica Neue','Noto Sans','DejaVu Sans',sans-serif";
const SVG_STYLE = "font-variant-numeric:tabular-nums;font-feature-settings:'tnum' 1";
const S = { body: 20, small: 18, detail: 18, time: 48 };

function clean(input: unknown): string {
  return String(input ?? "").replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();
}
function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function isWide(cp: number) {
  return (cp >= 0x1100 && cp <= 0x115F) || (cp >= 0x2E80 && cp <= 0xA4CF) || (cp >= 0xAC00 && cp <= 0xD7A3) ||
    (cp >= 0xF900 && cp <= 0xFAFF) || (cp >= 0xFE30 && cp <= 0xFE4F) || (cp >= 0xFF00 && cp <= 0xFF60) || (cp >= 0x1F000);
}
function textWidth(s: string, size: number) {
  let w = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    w += isWide(cp) ? 1.08 : /[WMwm@%]/.test(ch) ? 0.96 : /[A-Z]/.test(ch) ? 0.72 : /[0-9]/.test(ch) ? 0.6
      : /[ilj.,:;'|!I]/.test(ch) ? 0.34 : ch === " " ? 0.32 : /[a-z]/.test(ch) ? 0.58 : 0.66;
  }
  return w * size;
}
function fit(raw: unknown, size: number, maxW: number): string {
  const s = clean(raw);
  if (textWidth(s, size) <= maxW) return s;
  let out = "";
  for (const ch of Array.from(s)) { if (textWidth(out + ch + "\u2026", size) > maxW) break; out += ch; }
  const sp = out.lastIndexOf(" ");
  if (sp > out.length * 0.6) out = out.slice(0, sp);
  return out.trimEnd() + "\u2026";
}
/** Word wrap to pixel width; last line ellipsized if more remains (main views only). */
function wrap(raw: unknown, size: number, maxW: number, maxLines: number): string[] {
  const words = clean(raw).split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i]!;
    if (textWidth(next, size) <= maxW || !cur) { cur = next; continue; }
    lines.push(cur); cur = words[i]!;
    if (lines.length === maxLines) { lines[maxLines - 1] = fit(`${lines[maxLines - 1]} ${words.slice(i).join(" ")}`, size, maxW); return lines.map(l => fit(l, size, maxW)); }
  }
  if (cur) lines.push(cur);
  return lines.map(l => fit(l, size, maxW));
}

type Anchor = "start" | "end" | "middle";
const txt = (x: number, y: number, s: string, size: number, fill: string, anchor: Anchor = "start", weight = 400) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}"${weight !== 400 ? ` font-weight="${weight}"` : ""}>${esc(s)}</text>`;
const hline = (x1: number, x2: number, y: number, c = INK.faint) => `<path d="M${x1} ${y}H${x2}" stroke="${c}" stroke-width="1"/>`;
const vline = (x: number, y1: number, y2: number) => `<path d="M${x} ${y1}V${y2}" stroke="${INK.faint}" stroke-width="1"/>`;
const pill = (x: number, y: number, w: number, h: number, fill = INK.faint) => `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${h}" rx="5" fill="${fill}"/>`;
const A = (c: string) => `fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;

type Icon = "details" | "close" | "loadMore" | "viewAgenda" | "back" | "check" | "clock" | "calendar";
/** SVG path icons in a 16px box centred vertically on y. */
function icon(kind: Icon, x: number, y: number, c = INK.hi) {
  const a = A(c);
  switch (kind) {
    case "close": return `<path d="M${x + 3} ${y - 5}L${x + 13} ${y + 5}M${x + 13} ${y - 5}L${x + 3} ${y + 5}" ${a}/>`;
    case "loadMore": return `<path d="M${x + 8} ${y - 7}V${y + 5}M${x + 3} ${y}L${x + 8} ${y + 5}L${x + 13} ${y}" ${a}/>`;
    case "back": return `<path d="M${x + 11} ${y - 7}L${x + 4} ${y}L${x + 11} ${y + 7}" ${a}/>`;
    case "check": return `<path d="M${x + 2} ${y}L${x + 6.5} ${y + 5}L${x + 14} ${y - 5}" ${a}/>`;
    case "clock": return `<circle cx="${x + 8}" cy="${y}" r="7" ${a}/><path d="M${x + 8} ${y - 4}V${y}L${x + 11} ${y + 2}" ${a}/>`;
    case "calendar":
    case "viewAgenda": return `<rect x="${x + 1}" y="${y - 6}" width="14" height="13" rx="2" ${a}/><path d="M${x + 1} ${y - 2}H${x + 15}M${x + 5} ${y - 8}V${y - 4}M${x + 11} ${y - 8}V${y - 4}" ${a}/>`;
    default: return `<path d="M${x + 5} ${y - 7}L${x + 12} ${y}L${x + 5} ${y + 7}" ${a}/>`;
  }
}
const box = (x: number, y: number, checked: boolean) =>
  `<rect x="${x}" y="${y - 9}" width="18" height="18" rx="3" ${A(checked ? INK.mid : INK.lo)}/>` + (checked ? icon("check", x + 1, y, INK.hi) : "");

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + s.length.toString(36);
}

function frame(title: string, right: string, body: string, rail: { icon: Icon; label: string; hint: string }, layout: string, description: string): HudVisual {
  const rw = right ? textWidth(right, S.small) + 12 : 0;
  let svg = txt(PAD, 30, fit(title.toUpperCase(), S.small, W - PAD * 2 - rw), S.small, INK.mid, "start", 600);
  if (right) svg += txt(W - PAD, 30, right, S.small, INK.lo, "end");
  svg += hline(PAD, W - PAD, 42) + body + hline(PAD, W - PAD, RAIL);
  const hint = rail.hint ? fit(rail.hint, S.small, 220) : "";
  const hw = hint ? textWidth(hint, S.small) + 16 : 0;
  const label = fit(rail.label, S.body, W - PAD * 2 - 44 - hw);
  svg += `<rect x="${PAD - 4}" y="248" width="${Math.min(W - PAD * 2 - hw, textWidth(label, S.body) + 44)}" height="28" rx="6" fill="none" stroke="${INK.lo}" stroke-width="1"/>`;
  svg += icon(rail.icon, PAD + 4, 262) + txt(PAD + 30, 269, label, S.body, INK.hi, "start", 600);
  if (hint) svg += txt(W - PAD, 269, hint, S.small, INK.lo, "end");
  const full = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}" style="${SVG_STYLE}"><rect width="${W}" height="${H}" fill="#000000"/>${svg}</svg>`;
  return { svg: full, key: hash(full), description, layout, width: 576, height: 288 };
}

const isAllDay = (e: PresentationEvent) => !!e.allDay || /^\d{4}-\d{2}-\d{2}$/.test(e.start);
function actionIcon(a: SemanticView["action"]): Icon { return a === "details" ? "details" : a; }

/* ---------- details: all six prepaginated lines, verbatim ---------- */
function renderDetails(v: SemanticView): HudVisual {
  let body = "";
  v.detailLines.forEach((line, i) => {
    // Lines are already ≤26 code points; draw every character (control chars only become spaces).
    const s = String(line).replace(/[\u0000-\u001F\u007F]/g, " ");
    body += txt(PAD, 76 + i * 28, s, S.detail, i === 0 && v.detailPage === 0 ? INK.hi : INK.mid, "start", i === 0 && v.detailPage === 0 ? 600 : 400);
  });
  // page ticks on the right edge
  const n = v.detailPages;
  if (n > 1 && n <= 12) for (let k = 0; k < n; k++) {
    const y = 60 + k * Math.min(14, 160 / n);
    body += k === v.detailPage ? `<rect x="${W - PAD - 3}" y="${y - 4}" width="4" height="10" rx="2" fill="${INK.mid}"/>` : `<circle cx="${W - PAD - 1}" cy="${y + 1}" r="2" fill="${INK.lo}"/>`;
  }
  const page = `${v.detailPage + 1}/${n}`;
  return frame(`${v.presentation.title} \u00B7 Details`, `Page ${page}`, body,
    { icon: "back", label: "Click: back", hint: n > 1 ? "Up/down: pages" : "" }, "details",
    [`Details page ${page}.`, ...v.detailLines, "Up/down: pages. Click: back."].join("\n"));
}

/* ---------- agenda ---------- */
function renderAgenda(v: SemanticView): HudVisual {
  const p = v.presentation, events = p.events ?? [], zone = p.timeZone;
  const split = 330, lx = PAD, lw = split - PAD - 14, rx = split + 14, rw = W - PAD - rx;
  let body = vline(split, TOP + 2, RAIL - 10);
  const desc: string[] = [`${clean(p.title)}: ${events.length} event${events.length === 1 ? "" : "s"}${p.nextPageToken ? ", more available" : ""}.`];
  // Left: selected event or the explicit action.
  if (v.action === "close" || v.action === "loadMore") {
    const close = v.action === "close";
    body += icon(close ? "close" : "loadMore", lx, 92, INK.hi);
    body += txt(lx + 28, 99, close ? events.length ? "Close" : "No events" : "More events", 30, INK.hi, "start", 600);
    wrap(close ? events.length ? "Return to the app." : "Nothing scheduled in this range. Click to close." : "Load the next Calendar page.", S.body, lw, 2)
      .forEach((l, i) => body += txt(lx, 140 + i * 28, l, S.body, INK.mid));
    desc.push(`Selected: ${v.actionLabel}.`);
  } else if (v.event) {
    const e = v.event, time = eventTime(e, zone), allDay = isAllDay(e);
    const size = allDay ? 40 : Math.min(S.time, Math.floor(lw / Math.max(1, textWidth(time, 1))));
    body += txt(lx, TOP + 8 + size * 0.82, time, size, INK.hi, "start", 700);
    let y = TOP + size + 34;
    for (const l of wrap(e.title, 22, lw, 2)) { body += txt(lx, y, l, 22, INK.hi, "start", 600); y += 27; }
    body += icon("calendar", lx, y - 2, INK.lo) + txt(lx + 24, y + 4, fit(eventDate(e, zone), S.small, lw - 24), S.small, INK.mid);
    y += 26;
    const meta = [eventDuration(e), e.status ? clean(e.status) : ""].filter(Boolean).join(" \u00B7 ");
    if (meta && y < RAIL - 8) body += icon("clock", lx, y - 2, INK.lo) + txt(lx + 24, y + 4, fit(meta, S.small, lw - 24), S.small, INK.lo);
    desc.push(`Selected ${v.position}: ${clean(e.title)}, ${eventDate(e, zone)}, ${time}${meta ? `, ${meta}` : ""}.`);
  } else {
    body += txt(lx, 100, "No events", 30, INK.hi, "start", 600);
    wrap(p.message || "Nothing scheduled in this range.", S.body, lw, 3).forEach((l, i) => body += txt(lx, 140 + i * 28, l, S.body, INK.mid));
    desc.push("No events.");
  }
  // Right: chronological agenda with virtual action rows.
  type Row = { label: string; time: string; idx: number; action?: boolean };
  const rows: Row[] = events.map((e, i) => ({ label: e.title, time: isAllDay(e) ? "All day" : eventTime(e, zone).replace(/\s*(AM|PM)$/i,(_,part:string)=>part.slice(0,1).toLowerCase()), idx: i }));
  if (p.nextPageToken) rows.push({ label: "Load more", time: "", idx: events.length, action: true });
  rows.push({ label: "Close", time: "", idx: rows.length, action: true });
  const cap = 4, start = Math.max(0, Math.min(v.selected - 2, rows.length - cap));
  let y = TOP + 4;
  body += txt(rx, y + 14, "AGENDA", 16, INK.lo, "start", 600) + txt(W - PAD, y + 14, v.position, 16, INK.lo, "end");
  y += 24;
  for (const r of rows.slice(start, start + cap)) {
    const sel = r.idx === v.selected;
    if (sel) body += pill(rx - 6, y, rw + 10, 30) + `<rect x="${rx - 8}" y="${y}" width="3" height="30" rx="1.5" fill="${INK.hi}"/>`;
    if (r.action) {
      body += icon(r.label === "Close" ? "close" : "loadMore", rx, y + 15, sel ? INK.hi : INK.lo);
      body += txt(rx + 24, y + 21, r.label, S.small, sel ? INK.hi : INK.mid, "start", sel ? 600 : 400);
    } else {
      const tw = 78;
      body += txt(rx, y + 21, fit(r.time, 16, tw - 6), 16, sel ? INK.hi : INK.lo);
      body += txt(rx + tw, y + 21, fit(r.label, S.small, rw - tw), S.small, sel ? INK.hi : INK.mid, "start", sel ? 600 : 400);
    }
    y += 32;
  }
  if (start + cap < rows.length) body += `<path d="M${rx} 218l5 5 5-5" fill="none" stroke="${INK.mid}" stroke-width="2"/>`;
  if (zone) body += txt(W - PAD, RAIL - 8, fit(zone, 16, rw - 18), 16, INK.lo, "end");
  events.forEach(e => desc.push(`${eventTime(e, zone)} ${clean(e.title)}`));
  if (zone) desc.push(`Timezone: ${zone}.`);
  desc.push(`Action: ${v.actionLabel}.`);
  return frame(p.title, `${events.length}${p.nextPageToken ? "+" : ""} events`, body,
    { icon: actionIcon(v.action), label: v.actionLabel, hint: "Up/down: select" }, "agenda", desc.join("\n"));
}

/* ---------- confirmation ---------- */
function renderConfirmation(v: SemanticView): HudVisual {
  const p = v.presentation, e = v.event ?? p.events?.[0], zone = p.timeZone, cx = W / 2;
  let body = "";
  const desc = [`${clean(p.title)}.`];
  if (p.verifiedSaved === true) {
    const t = "Saved to Calendar", w = textWidth(t, S.small) + 26;
    body += icon("check", cx - w / 2, 220, INK.mid) + txt(cx - w / 2 + 26, 226, t, S.small, INK.mid);
    desc.push("Saved: verified.");
  }
  if (e) {
    const time = eventTime(e, zone);
    body += txt(cx, 116, fit(time, S.time, W - PAD * 2), S.time, INK.hi, "middle", 700);
    body += txt(cx, 154, fit(e.title, 24, W - PAD * 2), 24, INK.hi, "middle", 600);
    const meta = [eventDate(e, zone), eventDuration(e), zone].filter(Boolean).join(" \u00B7 ");
    body += txt(cx, 186, fit(meta, S.small, W - PAD * 2), S.small, INK.mid, "middle");
    if (e.status && p.verifiedSaved !== true) body += txt(cx, 222, fit(`Status: ${e.status}`, S.small, W - PAD * 2), S.small, INK.lo, "middle");
    desc.push(`${clean(e.title)}, ${eventDate(e, zone)}, ${time}${eventDuration(e) ? `, ${eventDuration(e)}` : ""}.`);
  } else if (p.message) {
    wrap(p.message, 22, W - PAD * 2, 4).forEach((l, i) => body += txt(cx, 120 + i * 30, l, 22, INK.hi, "middle"));
    desc.push(clean(p.message));
  }
  desc.push(`Action: ${v.actionLabel}.`);
  return frame(p.title, v.position, body, { icon: actionIcon(v.action), label: v.actionLabel, hint: "Up/down: choose" }, "confirmation", desc.join("\n"));
}

/* ---------- generic typed kinds ---------- */
function fieldRows(fields: { label: string; value: string }[], x: number, y: number, w: number, maxY: number): string {
  let s = "";
  for (const f of fields) {
    if (y + 28 > maxY) break;
    const val = fit(f.value, S.body, w * 0.6);
    s += txt(x, y + 20, fit(f.label, S.small, w - textWidth(val, S.body) - 16), S.small, INK.lo);
    s += txt(x + w, y + 20, val, S.body, INK.hi, "end", 600) + hline(x, x + w, y + 28);
    y += 30;
  }
  return s;
}
function renderGeneric(v: SemanticView): HudVisual {
  const p = v.presentation, items = p.items ?? [], w = W - PAD * 2;
  const desc = [`${clean(p.title)}.`];
  let body = "", y = TOP;
  if (p.message) { body += txt(PAD, y + 18, fit(p.message, S.small, w), S.small, INK.mid); y += 28; desc.push(clean(p.message)); }
  const metrics = p.metrics ?? [];
  const bars = p.kind === "analytics" ? barMetrics(metrics) : null;
  if (bars) {
    const max = Math.max(...bars.map(b => b.value)), rows = bars.slice(0, Math.floor((RAIL - 8 - y) / 30));
    const vals = rows.map(b => `${fmt(b.value)} ${b.unit}`);
    const valW = Math.max(...vals.map(t => textWidth(t, S.body))) + 8;
    const labW = Math.min(w * 0.36, Math.max(...rows.map(b => textWidth(clean(b.label), S.small))) + 10);
    const bw = w - labW - valW - 8;
    rows.forEach((b, k) => {
      body += txt(PAD, y + 20, fit(b.label, S.small, labW - 10), S.small, INK.mid);
      if (max > 0 && b.value > 0) body += `<rect x="${PAD + labW}" y="${y + 7}" width="${Math.max(3, bw * b.value / max)}" height="16" rx="2" fill="${INK.mid}"/>`;
      body += vline(PAD + labW, y + 3, y + 27);
      body += txt(W - PAD, y + 21, vals[k]!, S.body, INK.hi, "end", 700);
      y += 30;
    });
    if (rows.length < bars.length) body += txt(PAD, y + 16, `+${bars.length - rows.length} more \u00B7 open details`, 14, INK.lo);
    bars.forEach(b => desc.push(`${clean(b.label)}: ${fmt(b.value)} ${b.unit}`));
    desc.push(`Bars: zero-based, proportional, unit ${bars[0]!.unit}.`);
    desc.push(`Action: ${v.actionLabel}.`);
    return frame(p.title, `${bars.length} \u00B7 ${bars[0]!.unit}`, body, { icon: actionIcon(v.action), label: v.actionLabel, hint: "" }, "analytics+bars", desc.join("\n"));
  }
  if ((p.kind === "dashboard" || p.kind === "analytics") && metrics.length) {
    const shown = metrics.slice(0, items.length ? 2 : 3), cw = (w - (shown.length - 1) * 24) / shown.length;
    shown.forEach((m, k) => {
      const x = PAD + k * (cw + 24), val = clean(m.value) || "--", unit = clean(m.unit);
      const uw = unit ? textWidth(unit, S.body) + 6 : 0;
      const size = Math.max(28, Math.min(52, Math.floor((cw - uw) / Math.max(1, textWidth(val, 1)))));
      if (k) body += vline(x - 12, y + 4, y + 76);
      body += txt(x, y + 18, fit(m.label.toUpperCase(), 14, cw), 14, INK.lo, "start", 600);
      body += txt(x, y + 24 + size * 0.82, fit(val, size, cw - uw), size, INK.hi, "start", 700);
      if (unit) body += txt(x + Math.min(cw - uw, textWidth(val, size)) + 6, y + 24 + size * 0.82, unit, S.body, INK.mid);
    });
    metrics.forEach(m => desc.push(`${clean(m.label)}: ${clean(m.value)}${m.unit ? ` ${clean(m.unit)}` : ""}`));
    y += 92;
    body += hline(PAD, W - PAD, y - 6);
    const rest = metrics.slice(shown.length).map(m => ({ label: m.label, value: `${clean(m.value)}${m.unit ? ` ${clean(m.unit)}` : ""}` }));
    if (!items.length) body += fieldRows([...rest, ...(p.fields ?? [])], PAD, y, w, RAIL - 6);
  }
  if (items.length) {
    const check = p.kind === "checklist" || items.some(i => i.checked !== undefined);
    const cap = Math.max(1, Math.floor((RAIL - 6 - y) / 32)), start = Math.max(0, Math.min(v.selected - Math.floor(cap / 2), items.length - cap));
    items.slice(start, start + cap).forEach((it, k) => {
      const i = start + k, sel = i === v.selected && v.action === "details";
      if (sel) body += pill(PAD - 6, y, w + 12, 30);
      let x = PAD;
      if (check) { body += box(x, y + 15, !!it.checked); x += 30; }
      const sub = it.subtitle ? fit(it.subtitle, S.small, w * 0.4) : "";
      body += txt(x, y + 21, fit(it.title, S.body, W - PAD - x - (sub ? textWidth(sub, S.small) + 16 : 0)), S.body, it.checked && !sel ? INK.lo : INK.hi, "start", sel ? 600 : 400);
      if (sub) body += txt(W - PAD, y + 21, sub, S.small, INK.lo, "end");
      y += 32;
    });
    items.forEach(it => desc.push(`${it.checked === undefined ? "" : it.checked ? "Done: " : "Open: "}${clean(it.title)}${it.subtitle ? ` \u2014 ${clean(it.subtitle)}` : ""}`));
  } else if (p.fields?.length && !(metrics.length && (p.kind === "dashboard" || p.kind === "analytics"))) {
    body += fieldRows(p.fields, PAD, y, w, RAIL - 6);
  }
  (p.fields ?? []).forEach(f => desc.push(`${clean(f.label)}: ${clean(f.value)}`));
  if (!items.length && !p.fields?.length && !metrics.length && !p.message) body += txt(PAD, TOP + 30, "Nothing to show.", S.body, INK.mid);
  desc.push(`Action: ${v.actionLabel}.`);
  const right = items.length ? v.position : p.kind === "checklist" ? "" : "";
  return frame(p.title, right, body, { icon: actionIcon(v.action), label: v.actionLabel, hint: items.length ? "Up/down: select" : "" }, p.kind, desc.join("\n"));
}

/** Bars only for >=2 real finite non-negative numbers sharing one explicit unit. Numeric strings never qualify. */
function barMetrics(metrics: NonNullable<SemanticView["presentation"]["metrics"]>) {
  if (metrics.length < 2) return null;
  const unit = clean(metrics[0]!.unit);
  if (!unit) return null;
  for (const m of metrics) if (typeof m.value !== "number" || !Number.isFinite(m.value) || m.value < 0 || clean(m.unit) !== unit) return null;
  return metrics.map(m => ({ label: m.label, value: m.value as number, unit }));
}
function fmt(n: number) { return Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2); }

export function renderSemanticPresentation(view: SemanticView): HudVisual {
  if (view.mode === "details") return renderDetails(view);
  if (view.presentation.kind === "agenda") return renderAgenda(view);
  if (view.presentation.kind === "confirmation") return renderConfirmation(view);
  return renderGeneric(view);
}
