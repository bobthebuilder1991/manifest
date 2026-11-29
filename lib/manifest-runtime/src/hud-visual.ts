import { isVisible, getBlockValue, activeWarnings,queryCollection, type AppSpec, type Records, type Block } from "./index.ts";

/** Self-contained 576x288 SVG scene. Rasterized into four 288x144 tiles for the glasses. */
export type HudVisual = { svg: string; key: string; description: string; layout: string; width: 576; height: 288 };
export type HudVisualOptions = { now?: number; focusLabel?: string; focusIndex?: number; focusCount?: number; notice?: string; focusBlockId?: string;focusItemIndex?:number };

const W = 576, H = 288, PAD = 22;
// Monochrome green tonal ladder (device has 16 green levels; black is off).
const INK = { hi: "#83F6A3", mid: "#6FD08A", lo: "#3F8A55", faint: "#1F4A2C" };
const FONT = "'Segoe UI Variable Text','Segoe UI',system-ui,-apple-system,'Helvetica Neue','Noto Sans','DejaVu Sans',sans-serif";
/** Self-contained presentation: system sans, tabular digits, no external assets. */
const SVG_STYLE = "font-variant-numeric:tabular-nums;font-feature-settings:'tnum' 1";
const STROKE = 2, RULE = 1;
const S = { body: 20, small: 18, metric: 56, hero: 76 };

/* ---------- text safety + measurement ---------- */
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
  // Conservative proportional advances (biased wide so fitted labels never clip).
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    w += isWide(cp) ? 1.08 : /[WMwm@%]/.test(ch) ? 0.96 : /[A-Z]/.test(ch) ? 0.72 : /[0-9]/.test(ch) ? 0.6
      : /[ilj.,:;'|!I]/.test(ch) ? 0.34 : ch === " " ? 0.32 : /[a-z]/.test(ch) ? 0.58 : 0.66;
  }
  return w * size;
}
/** Fit to pixel width, cutting at a word boundary when that keeps most of the text. */
function fit(raw: unknown, size: number, maxW: number): string {
  const s = clean(raw);
  if (textWidth(s, size) <= maxW) return s;
  const chars = Array.from(s);
  let out = "";
  for (const ch of chars) {
    if (textWidth(out + ch + "\u2026", size) > maxW) break;
    out += ch;
  }
  const sp = out.lastIndexOf(" ");
  if (sp > out.length * 0.6) out = out.slice(0, sp);
  return out.trimEnd() + "\u2026";
}
function wrapText(raw: unknown, size: number, maxW: number, maxLines: number): { lines: string[]; truncated: boolean } {
  const words = clean(raw).split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  let i = 0;
  for (; i < words.length; i++) {
    const next = cur ? cur + " " + words[i] : words[i]!;
    if (textWidth(next, size) <= maxW) { cur = next; continue; }
    if (cur) lines.push(cur);
    cur = words[i]!;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && cur) { lines.push(cur); cur = ""; i = words.length; }
  const truncated = i < words.length || !!cur && lines.length >= maxLines;
  if (truncated && lines.length) lines[lines.length - 1] = fit(lines[lines.length - 1] + " \u2026\u2026", size, maxW).replace(/\s*\u2026+$/, "") + "\u2026";
  return { lines: lines.map(l => fit(l, size, maxW)), truncated };
}

/* ---------- svg primitives ---------- */
type Anchor = "start" | "end" | "middle";
const txt = (x: number, y: number, s: string, size: number, fill: string, anchor: Anchor = "start", weight = 400) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}"${weight !== 400 ? ` font-weight="${weight}"` : ""}>${esc(s)}</text>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, stroke?: string) =>
  `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${STROKE}"` : ""}/>`;
const hline = (x1: number, x2: number, y: number, c = INK.faint) => `<path d="M${x1} ${y}H${x2}" stroke="${c}" stroke-width="${RULE}"/>`;
const vline = (x: number, y1: number, y2: number) => `<path d="M${x} ${y1}V${y2}" stroke="${INK.faint}" stroke-width="${RULE}"/>`;
function bar(x: number, y: number, w: number, h: number, ratio: number) {
  const r = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  return rect(x, y, w, h, "none", INK.lo) + (r > 0 ? rect(x + 3, y + 3, (w - 6) * r, h - 6, INK.mid) : "");
}
const box = (x: number, y: number, size: number, checked: boolean) =>
  rect(x, y, size, size, "none", checked ? INK.mid : INK.lo) +
  (checked ? `<path d="M${x + 4} ${y + size / 2}L${x + size / 2 - 1} ${y + size - 5}L${x + size - 4} ${y + 4}" fill="none" stroke="${INK.hi}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"/>` : "");
const chevron = (x: number, y: number, c = INK.hi) => `<path d="M${x} ${y - 7}L${x + 7} ${y}L${x} ${y + 7}" fill="none" stroke="${c}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"/>`;
/** Drawn action icons in a 16px box centred on (x+8, y); consistent stroke weight. */
type IconKind = "play" | "pause" | "reset" | "go";
function icon(kind: IconKind, x: number, y: number, c = INK.hi) {
  const a = `fill="none" stroke="${c}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"`;
  if (kind === "play") return `<path d="M${x + 3} ${y - 7}L${x + 14} ${y}L${x + 3} ${y + 7}Z" ${a}/>`;
  if (kind === "pause") return `<path d="M${x + 4} ${y - 7}V${y + 7}M${x + 12} ${y - 7}V${y + 7}" ${a}/>`;
  if (kind === "reset") return `<path d="M${x + 13.5} ${y + 3}A6.5 6.5 0 1 1 ${x + 12} ${y - 4.5}" ${a}/><path d="M${x + 13} ${y - 9}V${y - 4}H${x + 8}" ${a}/>`;
  return chevron(x + 4, y, c);
}
function dots(i: number, n: number, xEnd: number, y: number) {
  let o = "";
  for (let k = 0; k < n; k++) { const x = xEnd - (n - 1 - k) * 11 - 3; o += k === i ? `<rect x="${x - 6}" y="${y - 2.5}" width="12" height="5" rx="2.5" fill="${INK.mid}"/>` : `<circle cx="${x}" cy="${y}" r="2" fill="${INK.lo}"/>`; }
  return o;
}

/* ---------- formatting ---------- */
function num(v: unknown): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return clean(v) || "--";
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
  if (abs >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (abs >= 1e5) return Math.round(n / 1e3) + "K";
  if (Number.isInteger(n)) return n.toLocaleString("en-US");
  return n.toFixed(abs >= 100 ? 0 : abs >= 10 ? 1 : 2);
}
function clock(sec: number) {
  const s = Math.max(0, Math.ceil(sec - 1e-6));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
}
function scalarText(b: Block, v: unknown): { value: string; unit: string } {
  if (b.type === "aggregate" && b.aggregate === "percent") return { value: Number(v).toFixed(1), unit: "%" };
  if (b.type === "calculation" && b.operation === "rate_per_minute") return { value: Number(v).toFixed(2), unit: "/min" };
  return { value: num(v), unit: "" };
}
function cellText(v: unknown): string {
  if (v === null || v === undefined || v === "") return "--";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return num(v);
  if (Array.isArray(v)) return v.map(cellText).join(", ");
  return clean(v);
}
/** Measure group for a bar chart: same aggregate op on the same field means a shared unit. */
const measureKey = (b: Block) => `${b.collectionId}|${b.aggregate}|${b.aggregateField ?? ""}`;

/* ---------- block model ---------- */
type Item = { block: Block; value: any;query?:ReturnType<typeof queryCollection> };
const isScalar = (i: Item) => i.block.type === "counter" || i.block.type === "calculation" || (i.block.type === "aggregate" && !Array.isArray(i.value));
const isGroups = (i: Item) => i.block.type === "aggregate" && Array.isArray(i.value);

function describeItem(i: Item, spec: AppSpec): string[] {
  const b = i.block, v = i.value, label = clean(b.label);
  switch (b.type) {
    case "text": return [clean(b.text ?? b.label)];
    case "timer": return [`${label}: ${clock(v)} remaining of ${clock(b.duration ?? 0)}`];
    case "checklist": {
      const items = b.items ?? [];
      return [`${label}: ${items.filter((_, k) => v[k]).length} of ${items.length} done`, ...items.map((t, k) => `${v[k] ? "Done" : "Open"}: ${clean(t)}`)];
    }
    case "form": return (b.fields ?? []).map(f => `${clean(f.label)}: ${cellText(v[f.key])}`);
    case "navigation": return [`Go to ${label}`];
    case "recordForm": return [`${label}: add or edit on phone`];
    case "collectionList": {
      const col = spec.collections?.find(c => c.id === b.collectionId);
      const keys = b.displayFields?.length ? b.displayFields : col?.fields.slice(0, 2).map(f => f.key) ?? [];
      const rows = v as Records[];
      return [`${label}: ${rows.length} shown${i.query?` of ${i.query.total} matches, page ${i.query.page}/${i.query.pageCount}`:""}`, ...rows.map(r => keys.map(k => `${clean(col?.fields.find(f => f.key === k)?.label ?? k)} ${cellText(r[k])}`).join(", "))];
    }
    default:
      if (b.type === "aggregate" && Array.isArray(v)) return [`${label}:`, ...v.map((g: any) => `${clean(g.label) || "(none)"}: ${scalarText(b, g.value).value}${scalarText(b, g.value).unit}`)]; { const t = scalarText(b, v); return [`${label}: ${t.value}${t.unit}`]; }
  }
}

/* ---------- region renderers (return svg + consumed height) ---------- */
type Region = { x: number; y: number; w: number; h: number };
type Out = { svg: string; used: number };

function renderMetrics(items: Item[], r: Region): Out {
  const n = Math.min(2, items.length);
  const colW = (r.w - (n - 1) * 24) / n;
  const size = n === 1 ? S.hero : S.metric;
  let svg = "";
  items.slice(0, n).forEach((it, k) => {
    const x = r.x + k * (colW + 24);
    const t = scalarText(it.block, it.value);
    const unitW = t.unit ? textWidth(t.unit, S.body) + 6 : 0;
    const vsize = Math.max(32, Math.min(size, Math.floor((colW - unitW) / Math.max(1, textWidth(t.value, 1)))));
    svg += txt(x, r.y + S.small, fit(it.block.label.toUpperCase(), S.small, colW), S.small, INK.lo);
    svg += txt(x, r.y + S.small + 6 + vsize * 0.82, t.value, vsize, INK.hi, "start", 700);
    if (t.unit) svg += txt(x + textWidth(t.value, vsize) + 6, r.y + S.small + 6 + vsize * 0.82, t.unit, S.body, INK.mid);
    if (k > 0) svg += vline(x - 12, r.y + 4, r.y + S.small + 6 + vsize);
  });
  return { svg, used: S.small + 10 + (n === 1 ? size : Math.max(32, Math.min(size, size))) * 0.9 };
}

function renderTimer(it: Item, r: Region): Out {
  const dur = it.block.duration ?? 0;
  const left = Number(it.value) || 0;
  let svg = txt(r.x, r.y + S.small, fit(it.block.label.toUpperCase(), S.small, r.w - 140), S.small, INK.lo);
  svg += txt(r.x + r.w, r.y + S.small, `of ${clock(dur)}`, S.small, INK.lo, "end");
  const big = clock(left);
  const size = Math.min(S.hero, Math.floor(r.w / textWidth(big, 1)));
  svg += txt(r.x, r.y + S.small + 8 + size * 0.82, big, size, INK.hi, "start", 700);
  const by = r.y + S.small + 8 + size * 0.82 + 14;
  if (dur > 0) svg += bar(r.x, by, r.w, 16, (dur - left) / dur);
  return { svg, used: by - r.y + (dur > 0 ? 16 : 0) };
}

function renderChecklist(it: Item, r: Region, maxRows: number,focusItemIndex?:number): Out & { hidden: number } {
  const items = it.block.items ?? [];
  const done = items.filter((_, k) => it.value[k]).length;
  const head = `${done}/${items.length}`;
  let svg = txt(r.x, r.y + S.small, fit(it.block.label.toUpperCase(), S.small, r.w * 0.5), S.small, INK.lo);
  svg += txt(r.x + r.w, r.y + S.body, head, S.body, INK.hi, "end", 700);
  const bx = r.x + r.w * 0.5 + 8, bw = r.w * 0.5 - textWidth(head, S.body) - 22;
  if (items.length && bw > 40) svg += bar(bx, r.y + 4, bw, 14, done / items.length);
  // Open items first: that is what a glance needs.
  const order = items.map((t, k) => ({ t, k, d: !!it.value[k] })).sort((a, b) =>
    Number(b.k===focusItemIndex)-Number(a.k===focusItemIndex)||Number(a.d)-Number(b.d));
  const rowH = 30;
  const fitRows = Math.max(0, Math.min(maxRows, Math.floor((r.h - 32) / rowH)));
  const visible = order.length > fitRows ? order.slice(0, Math.max(0, fitRows - 1)) : order;
  const hidden = order.length - visible.length;
  let y = r.y + 34;
  for (const row of visible) {
    if(row.k===focusItemIndex)svg+=rect(r.x-4,y-4,r.w+8,27,INK.faint);
    svg += box(r.x, y, 18, row.d);
    svg += txt(r.x + 30, y + 16, fit(row.t, S.body, r.w - 30), S.body, row.d&&row.k!==focusItemIndex ? INK.lo : INK.hi);
    y += rowH;
  }
  if (hidden > 0) { svg += txt(r.x + 30, y + 16, `+${hidden} more`, S.small, INK.lo); y += rowH; }
  return { svg, used: y - r.y, hidden };
}

function renderList(it: Item, spec: AppSpec, r: Region): Out {
  const col = spec.collections?.find(c => c.id === it.block.collectionId);
  const keys = (it.block.displayFields?.length ? it.block.displayFields : col?.fields.slice(0, 2).map(f => f.key) ?? []).slice(0, 3);
  const rows = (it.value as Records[]) ?? [];
  let svg = txt(r.x, r.y + S.small, fit(it.block.label.toUpperCase(), S.small, r.w - 110), S.small, INK.lo);
  svg += txt(r.x + r.w, r.y + S.small, it.query?`${it.query.total} · ${it.query.page}/${it.query.pageCount}`:`${rows.length} items`, S.small, INK.lo, "end");
  if (!rows.length) return { svg: svg + txt(r.x, r.y + 52, "Nothing here yet", S.body, INK.mid), used: 60 };
  const rowH = 30;
  const cap = Math.max(1, Math.floor((r.h - 30) / rowH));
  const shown = rows.length > cap ? rows.slice(0, cap - 1) : rows;
  const cells = shown.map(row => keys.map(k => cellText(row[k])));
  // Aligned columns: first column flexes, trailing columns sized to their widest real value, right-aligned when numeric.
  const numeric = keys.map(k => { const f = col?.fields.find(x => x.key === k); return f?.type === "number"; });
  const trailW = keys.slice(1).map((_, c) => Math.min(r.w * 0.3, Math.max(...cells.map(cs => textWidth(cs[c + 1] ?? "", S.body)), 30)));
  const firstW = r.w - trailW.reduce((a, b) => a + b + 18, 0);
  let y = r.y + 30;
  for (const cs of cells) {
    svg += txt(r.x, y + 20, fit(cs[0], S.body, firstW - 8), S.body, INK.hi);
    let x = r.x + firstW;
    trailW.forEach((w, c) => {
      x += 18;
      const v = fit(cs[c + 1], S.small, w);
      svg += numeric[c + 1] ? txt(x + w, y + 20, v, S.small, INK.mid, "end") : txt(x, y + 20, v, S.small, INK.mid);
      x += w;
    });
    svg += hline(r.x, r.x + r.w, y + rowH - 2);
    y += rowH;
  }
  if (shown.length < rows.length) { svg += txt(r.x, y + 20, `+${rows.length - shown.length} more`, S.small, INK.lo); y += rowH; }
  return { svg, used: y - r.y };
}

/** Zero-based horizontal bars, one measure only, real labels and values. Falls back to rows when values go negative. */
function renderGroups(it: Item, r: Region): Out {
  const groups = (it.value as any[]).map(g => ({ label: clean(g.label) || "(none)", value: Number(g.value) }))
    .filter(g => Number.isFinite(g.value)).sort((a, b) => b.value - a.value);
  let svg = txt(r.x, r.y + S.small, fit(it.block.label.toUpperCase(), S.small, r.w - 110), S.small, INK.lo);
  svg += txt(r.x + r.w, r.y + S.small, `${groups.length} ${groups.length === 1 ? "group" : "groups"}`, S.small, INK.lo, "end");
  if (!groups.length) return { svg: svg + txt(r.x, r.y + 52, "No data yet", S.body, INK.mid), used: 60 };
  const chart = groups.every(g => g.value >= 0) && groups.some(g => g.value > 0);
  const max = Math.max(...groups.map(g => g.value), 0);
  const rowH = 30, cap = Math.max(1, Math.floor((r.h - 30) / rowH));
  const shown = groups.length > cap ? groups.slice(0, cap - 1) : groups;
  const vals = shown.map(g => { const t = scalarText(it.block, g.value); return t.value + t.unit; });
  const valW = Math.max(...vals.map(v => textWidth(v, S.body))) + 4;
  const labW = Math.min(r.w * 0.38, Math.max(...shown.map(g => textWidth(g.label, S.small))) + 8);
  let y = r.y + 30;
  shown.forEach((g, k) => {
    svg += txt(r.x, y + 20, fit(g.label, S.small, labW - 8), S.small, INK.mid);
    if (chart) {
      const bw = (r.w - labW - valW - 12) * (g.value / max);
      svg += rect(r.x + labW, y + 7, Math.max(g.value > 0 ? 3 : 0, bw), 16, INK.mid);
      svg += `<path d="M${r.x + labW} ${y + 3}V${y + 27}" stroke="${INK.lo}" stroke-width="${RULE}"/>`;
    }
    svg += txt(r.x + r.w, y + 21, vals[k]!, S.body, INK.hi, "end", 700);
    y += rowH;
  });
  if (shown.length < groups.length) { svg += txt(r.x, y + 20, `+${groups.length - shown.length} more`, S.small, INK.lo); y += rowH; }
  return { svg, used: y - r.y };
}

function renderLines(lines: { label: string; value?: string; dim?: boolean }[], r: Region): Out & { hidden: number } {
  const rowH = 30, cap = Math.max(0, Math.floor(r.h / rowH));
  const shown = lines.length > cap ? lines.slice(0, Math.max(0, cap - 1)) : lines;
  let svg = "", y = r.y;
  for (const l of shown) {
    if (l.value !== undefined) {
      const v = fit(l.value, S.body, r.w * 0.45);
      svg += txt(r.x, y + 20, fit(l.label, S.small, r.w - textWidth(v, S.body) - 20), S.small, INK.lo);
      svg += txt(r.x + r.w, y + 20, v, S.body, INK.hi, "end", 700);
    } else svg += txt(r.x, y + 20, fit(l.label, S.body, r.w), S.body, l.dim ? INK.lo : INK.mid);
    y += rowH;
  }
  const hidden = lines.length - shown.length;
  if (hidden > 0) { svg += txt(r.x, y + 20, `+${hidden} more`, S.small, INK.lo); y += rowH; }
  return { svg, used: y - r.y, hidden };
}

function compactLines(it: Item, spec: AppSpec): { label: string; value?: string; dim?: boolean }[] {
  const b = it.block, v = it.value;
  if (isScalar(it)) { const t = scalarText(b, v); return [{ label: b.label, value: t.value + t.unit }]; }
  if (b.type === "timer") return [{ label: b.label, value: clock(v) }];
  if (b.type === "checklist") { const items = b.items ?? []; return [{ label: b.label, value: `${items.filter((_, k) => v[k]).length}/${items.length}` }]; }
  if (b.type === "form") return (b.fields ?? []).map(f => ({ label: f.label, value: cellText(v[f.key]) }));
  if (b.type === "collectionList") return [{ label: b.label, value: `${(v as any[]).length} items` }];
  if (b.type === "recordForm") return [{ label: `${clean(b.label)}: add or edit on phone`, dim: true }];
  if (b.type === "navigation") return [{ label: `${clean(b.label)}`, dim: true }];
  if (isGroups(it)) return [{ label: b.label, value: `${(v as any[]).length} groups` }];
  if (b.type === "text") return [{ label: clean(b.text ?? b.label) }];
  void spec;
  return [];
}

/* ---------- frame ---------- */
type FocusView = { text: string; icon: IconKind; index?: number; count?: number };
function frame(title: string, page: string, notice: string | undefined, focus: FocusView | undefined, counter: string, bodySvg: string, layout: string, description: string): HudVisual {
  let svg = "";
  // Header: quiet title, page index right.
  const pageW = page ? textWidth(page, S.small) + 12 : 0;
  svg += txt(PAD, 30, fit(title.toUpperCase(), S.small, W - PAD * 2 - pageW), S.small, INK.mid, "start", 600);
  if (page) svg += txt(W - PAD, 30, page, S.small, INK.lo, "end");
  if (notice) {
    svg += rect(PAD, 40, W - PAD * 2, 30, INK.faint);
    svg += `<path d="M${PAD + 14} 47V59M${PAD + 14} 63V65" stroke="${INK.hi}" stroke-width="${STROKE}" stroke-linecap="round"/>`;
    svg += txt(PAD + 30, 62, fit(notice, S.small, W - PAD * 2 - 40), S.small, INK.hi);
  } else svg += hline(PAD, W - PAD, 42);
  svg += bodySvg;
  // Focus action rail: always present.
  svg += hline(PAD, W - PAD, 240);
  if (focus) {
    // Selected action: drawn icon in a subtle focus pill, concise label, quiet position indicator.
    const useDots = !!focus.count && focus.count <= 8 && focus.index !== undefined;
    const cw = useDots ? focus.count! * 11 + 10 : counter ? textWidth(counter, S.small) + 16 : 0;
    const label = fit(focus.text, S.body, W - PAD * 2 - 40 - cw);
    svg += `<rect x="${PAD - 4}" y="248" width="${Math.min(W - PAD * 2 - cw, textWidth(label, S.body) + 44)}" height="28" rx="6" fill="none" stroke="${INK.lo}" stroke-width="${RULE}"/>`;
    svg += icon(focus.icon, PAD + 4, 263, INK.hi);
    svg += txt(PAD + 30, 270, label, S.body, INK.hi, "start", 600);
    if (useDots) svg += dots(focus.index!, focus.count!, W - PAD, 263);
    else if (counter) svg += txt(W - PAD, 270, counter, S.small, INK.lo, "end");
  } else svg += txt(PAD, 269, "Read only \u00B7 swipe for screens", S.small, INK.lo);
  const full = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}" style="${SVG_STYLE}"><rect width="${W}" height="${H}" fill="#000000"/>${svg}</svg>`;
  return { svg: full, key: hash(full), description, layout, width: 576, height: 288 };
}
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + s.length.toString(36);
}

/* ---------- public ---------- */
export function buildHudVisual(spec: AppSpec, records: Records, screenId?: string, options: HudVisualOptions = {}): HudVisual {
  const now = options.now ?? Date.now();
  const screen = spec.screens.find(s => s.id === screenId) ?? spec.screens[0];
  if (!screen) return visualFromText("");
  const sIdx = spec.screens.indexOf(screen);
  const page = spec.screens.length > 1 ? `${sIdx + 1}/${spec.screens.length}` : "";
  let notice = options.notice ? clean(options.notice) : undefined;
  if (!notice) { try { const w = activeWarnings(spec, records, now); if (w.length) notice = clean(w.at(-1)!.message); } catch { /* ignore */ } }
  const items: Item[] = [],unavailable:string[]=[];
  for (const block of screen.blocks) {
    if (!isVisible(block, records)) continue;
    try {
      const query=block.type==="collectionList"?queryCollection(spec,records,block,now):undefined;
      items.push({block,value:query?query.rows:getBlockValue(block,records,now,spec),query});
    }
    catch { unavailable.push(clean(block.label)); }
  }
  if(unavailable.length&&!notice)notice="A value is unavailable. Check companion.";
  const usable = items.filter(i => i.value !== null || i.block.type === "text" || i.block.type === "navigation");
  const focusBlock = usable.find(i => i.block.id === options.focusBlockId);
  const counter = options.focusCount && options.focusIndex !== undefined ? `${options.focusIndex + 1}/${options.focusCount}` : "";

  const top = notice ? 80 : 52;
  const region: Region = { x: PAD, y: top, w: W - PAD * 2, h: 238 - top };
  const scalars = usable.filter(isScalar);
  let hero: Item[] = [];
  let layout = "narrative";

  // Choose the hero by block type and focus, never by names.
  if (focusBlock?.block.type === "timer") { hero = [focusBlock]; layout = "timer"; }
  else if (focusBlock?.block.type === "checklist") { hero = [focusBlock]; layout = "checklist"; }
  else if (focusBlock && isScalar(focusBlock)) {
    hero = [focusBlock, ...scalars.filter(s => s !== focusBlock)].slice(0, 2); layout = "metrics";
  }
  else if (usable.find(i => i.block.type === "timer")) { hero = [usable.find(i => i.block.type === "timer")!]; layout = "timer"; }
  else if (scalars.length) { hero = scalars.slice(0, 2); layout = "metrics"; }
  else if (usable.find(i => i.block.type === "checklist")) { hero = [usable.find(i => i.block.type === "checklist")!]; layout = "checklist"; }
  else if (usable.find(isGroups)) { hero = [usable.find(isGroups)!]; layout = "chart"; }
  else if (usable.find(i => i.block.type === "collectionList")) { hero = [usable.find(i => i.block.type === "collectionList")!]; layout = "list"; }

  let body = "", used = 0;
  if (layout === "timer") { const o = renderTimer(hero[0]!, region); body += o.svg; used = o.used; }
  else if (layout === "metrics") { const o = renderMetrics(hero, region); body += o.svg; used = o.used; }
  else if (layout === "checklist") { const o = renderChecklist(hero[0]!, region, 6,options.focusItemIndex); body += o.svg; used = o.used; }
  else if (layout === "chart") { const o = renderGroups(hero[0]!, region); body += o.svg; used = o.used; }
  else if (layout === "list") { const o = renderList(hero[0]!, spec, region); body += o.svg; used = o.used; }

  let rest = usable.filter(i => !hero.includes(i));
  // Split: one prominent total beside its real category breakdown (only when a grouped aggregate exists).
  const sideGroups = rest.find(isGroups);
  if (layout === "metrics" && hero.length === 1 && sideGroups) {
    const left: Region = { x: PAD, y: region.y, w: 190, h: region.h };
    const right: Region = { x: PAD + 214, y: region.y, w: region.w - 214, h: region.h };
    body = renderMetrics(hero, left).svg + vline(PAD + 202, region.y + 4, region.y + region.h - 6) + renderGroups(sideGroups, right).svg;
    rest = rest.filter(i => i !== sideGroups);
    used = region.h; layout = "metric+chart";
    if (rest.length) {
      const l = renderLines(rest.flatMap(i => compactLines(i, spec)), { x: PAD, y: region.y + 130, w: 180, h: region.h - 130 });
      body += l.svg;
      rest = [];
    }
  }
  // Secondary running timer beside paired metrics: compact framed clock, centered.
  const sideTimer = rest.find(i => i.block.type === "timer");
  if (layout === "metrics" && sideTimer) {
    const c = clock(sideTimer.value), cw = textWidth(c, 30) + 28, y = region.y + used + 10;
    if (y + 44 <= region.y + region.h) {
      body += rect(W / 2 - cw / 2, y, cw, 42, "none", INK.lo) + txt(W / 2, y + 32, c, 30, INK.hi, "middle", 700);
      body += txt(PAD, y + 28, fit(sideTimer.block.label, S.small, W / 2 - cw / 2 - PAD - 8), S.small, INK.lo);
      used += 56; layout += "+timer";
      rest = rest.filter(i => i !== sideTimer);
    }
  }
  const below: Region = { x: PAD, y: region.y + used + (used ? 14 : 0), w: region.w, h: region.h - used - (used ? 14 : 0) };
  if (rest.length && below.h >= 30) {
    // Supplementary: a real chart or list if it fits, else compact aligned rows.
    const groups = rest.find(isGroups);
    const list = rest.find(i => i.block.type === "collectionList");
    const rich = groups ?? list;
    if (rich && below.h >= 90 && rest.length === 1) {
      if (used) body += hline(PAD, W - PAD, below.y - 8);
      body += (groups ? renderGroups(groups, below) : renderList(list!, spec, below)).svg;
      layout += groups ? "+chart" : "+list";
    } else if (!used && rest.every(i => i.block.type === "text" || i.block.type === "navigation")) {
      const prose = rest.map(i => i.block.type === "text" ? clean(i.block.text ?? i.block.label) : "").filter(Boolean).join(" ");
      const navs = rest.filter(i => i.block.type === "navigation");
      const maxLines = Math.max(1, Math.floor((below.h - navs.length * 30) / 30));
      const w = wrapText(prose, S.body, below.w, maxLines);
      let y = below.y;
      w.lines.forEach(l => { body += txt(PAD, y + 22, l, S.body, INK.hi); y += 30; });
      navs.slice(0, Math.max(0, Math.floor((below.y + below.h - y) / 30))).forEach(n => { body += chevron(PAD + 2, y + 15, INK.lo) + txt(PAD + 20, y + 22, fit(n.block.label, S.small, below.w - 20), S.small, INK.mid); y += 30; });
    } else {
      if (used) body += hline(PAD, W - PAD, below.y - 8);
      body += renderLines(rest.flatMap(i => compactLines(i, spec)), below).svg;
    }
  } else if (!usable.length) body += txt(PAD, region.y + 30, "Nothing to show on this screen.", S.body, INK.mid);

  const focus = options.focusLabel ? clean(options.focusLabel) : undefined;
  const focusView = focus ? focusPresentation(focus, screen.blocks.find(b => b.id === options.focusBlockId), screen.blocks, options) : undefined;
  const desc = [
    `${clean(screen.title)}${page ? `, screen ${page}` : ""}.`,
    notice ? `Notice: ${notice}.` : "",
    ...usable.flatMap(i => describeItem(i, spec)),
    ...unavailable.map(label=>`${label}: unavailable; check companion.`),
    focus ? `Selected action${counter ? ` ${counter}` : ""}: ${focus}.` : "Read only.",
  ].filter(Boolean).join("\n");
  return frame(screen.title, page, notice, focusView, counter, body, layout, desc);
}

/** Presentation-only shortening of the controller's label; the full label stays in the description. */
function focusPresentation(full: string, block: Block | undefined, blocks: Block[], o: HudVisualOptions): FocusView {
  const base = { index: o.focusIndex, count: o.focusCount };
  if (!block) return { text: full, icon: "go", ...base };
  // Match the controller's generic display-label normalization only. This does
  // not parse commands or change action IDs, dispatch or confirmation semantics.
  const label = clean(block.label).replace(block.type==="timer"?/^(start|pause|resume|reset)\s+/i:/^$/,""),
    lf = full.toLowerCase(), ll = label.toLowerCase();
  let verb = "";
  if (ll && lf.endsWith(" " + ll)) verb = full.slice(0, full.length - label.length).trim();
  else if (ll && lf.startsWith(ll + " ")) verb = full.slice(label.length).trim();
  const vl = verb.toLowerCase();
  const kind: IconKind = block.type !== "timer" ? "go" : /^(start|resume)\b/.test(vl) ? "play" : /^pause\b/.test(vl) ? "pause" : /^reset\b/.test(vl) ? "reset" : "go";
  if (block.type !== "timer" || !verb || !/^[A-Za-z][A-Za-z ]{0,14}$/.test(verb)) return { text: full, icon: kind, ...base };
  const siblings = blocks.filter(b => b.type === "timer").length;
  const v = verb.charAt(0).toUpperCase() + verb.slice(1);
  const text = siblings > 1 ? `${v} \u00B7 ${label}` : vl === "start" ? `${v} clock` : v;
  return { text, icon: kind, ...base };
}

/** Honest fallback: draws the text lines as text. Never infers charts or metrics from untyped text. */
export function visualFromText(text: string): HudVisual {
  const raw = String(text ?? "").split("\n").map(clean);
  while (raw.length && !raw[raw.length - 1]) raw.pop();
  const [first = "", ...rest] = raw;
  const lines = rest.filter((l, i) => l || (rest[i - 1] ?? "") !== "");
  const cap = 7;
  const shown = lines.length > cap ? lines.slice(0, cap - 1) : lines;
  let svg = txt(PAD, 32, fit((first || "Manifest").toUpperCase(), S.small, W - PAD * 2), S.small, INK.mid, "start", 600) + hline(PAD, W - PAD, 44);
  let y = 72;
  for (const l of shown) { if (l) svg += txt(PAD, y, fit(l, S.body, W - PAD * 2), S.body, INK.hi); y += 29; }
  if (shown.length < lines.length) svg += txt(PAD, y, `+${lines.length - shown.length} more lines`, S.small, INK.lo);
  const full = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}" style="${SVG_STYLE}"><rect width="${W}" height="${H}" fill="#000000"/>${svg}</svg>`;
  return { svg: full, key: hash(full), description: raw.filter(Boolean).join("\n"), layout: "text", width: 576, height: 288 };
}
