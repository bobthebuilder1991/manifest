import * as RT from "@workspace/manifest-runtime";
import type { AppSpec, Block, RuntimeInput } from "@workspace/api-client-react";

export type Records = Record<string, unknown>;

const cache = new WeakMap<object, RT.AppSpec>();
export function rs(spec: AppSpec): RT.AppSpec {
  const hit = cache.get(spec);
  if (hit) return hit;
  const out = RT.AppSpecSchema.parse(spec);
  cache.set(spec, out);
  return out;
}

export function render(spec: AppSpec, records: Records, screenId: string, now: number): string {
  try {
    return String(RT.renderScreen(rs(spec), records as never, screenId as never, now as never));
  } catch (e) {
    return `RENDER ERROR\n${e instanceof Error ? e.message : String(e)}`;
  }
}

export function blockValue(block: Block, records: Records, now: number, spec?: AppSpec): unknown {
  try {
    return RT.getBlockValue(block as never, records as never, now as never, spec ? rs(spec) as never : undefined);
  } catch {
    return undefined;
  }
}

export function visible(block: Block, records: Records): boolean {
  try {
    return Boolean(RT.isVisible(block as never, records as never));
  } catch {
    return false;
  }
}

export function apply(spec: AppSpec, records: Records, input: RuntimeInput, now: number): Records {
  const out = RT.applyAction(rs(spec), records as never, input as never, now as never) as unknown;
  return out as Records;
}

export function canUndo(records: Records): boolean {
  return RT.canUndo(records as never);
}

export function activeWarnings(spec: AppSpec, records: Records, now: number): Array<{ id: string; message: string }> {
  return RT.activeWarnings(rs(spec), records as never, now);
}

export type DefinitionCheck = { ok: boolean; issues: string[] };

export function checkDefinition(spec: AppSpec): DefinitionCheck {
  try {
    const r = RT.validateDefinition(spec) as unknown;
    if (r === true || r === undefined || r === null) return { ok: true, issues: [] };
    if (Array.isArray(r)) return { ok: r.length === 0, issues: r.map((x) => (typeof x === "string" ? x : JSON.stringify(x))) };
    if (typeof r === "object") {
      const o = r as Record<string, unknown>;
      const list = (o.errors ?? o.issues ?? o.problems ?? []) as unknown[];
      const issues = Array.isArray(list) ? list.map((x) => (typeof x === "string" ? x : (x as { message?: string })?.message ?? JSON.stringify(x))) : [];
      const ok = typeof o.valid === "boolean" ? o.valid : typeof o.ok === "boolean" ? o.ok : typeof o.success === "boolean" ? o.success : issues.length === 0;
      return { ok, issues };
    }
    return { ok: Boolean(r), issues: [] };
  } catch (e) {
    return { ok: false, issues: [e instanceof Error ? e.message : String(e)] };
  }
}

export function formatValue(block: Block, v: unknown): string {
  if (v === undefined || v === null || v === "") return "--";
  if (block.type === "timer" && typeof v === "number") {
    const s = Math.max(0, Math.round(v));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }
  if (block.type === "timer" && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const rem = (o.remaining ?? o.remainingSeconds ?? o.seconds) as number | undefined;
    if (typeof rem === "number") return formatValue(block, rem);
  }
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export function timerRunning(v: unknown, raw: unknown): boolean {
  for (const o of [v, raw]) {
    if (o && typeof o === "object") {
      const r = o as Record<string, unknown>;
      if (typeof r.running === "boolean") return r.running;
      if (typeof r.startedAt === "number") return true;
    }
  }
  return false;
}

export function checklistChecked(v: unknown, raw: unknown, i: number): boolean {
  for (const o of [v, raw]) {
    if (Array.isArray(o)) return Boolean(o[i]);
    if (o && typeof o === "object") {
      const r = o as Record<string, unknown>;
      const arr = r.checked ?? r.done ?? r.items;
      if (Array.isArray(arr)) {
        if (arr.every((x) => typeof x === "number")) return (arr as number[]).includes(i);
        const it = arr[i];
        if (it && typeof it === "object") return Boolean((it as { done?: boolean; checked?: boolean }).done ?? (it as { checked?: boolean }).checked);
        return Boolean(it);
      }
      if (String(i) in r) return Boolean(r[String(i)]);
    }
  }
  return false;
}

const LOCAL_KEY = (id: string) => `manifest.local.${id}`;
export function loadLocal(id: string): { records: Records; savedAt: number } | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY(id));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function saveLocal(id: string, records: Records) {
  try {
    localStorage.setItem(LOCAL_KEY(id), JSON.stringify({ records, savedAt: Date.now() }));
  } catch {
    /* storage full or blocked: preview stays in memory only */
  }
}
export function clearLocal(id: string) {
  try { localStorage.removeItem(LOCAL_KEY(id)); } catch { /* ignore */ }
}
