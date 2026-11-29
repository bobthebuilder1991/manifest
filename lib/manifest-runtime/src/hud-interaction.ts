import { applyAction, canUndo, getBlockValue, isVisible, queryCollection, renderScreen, type AppSpec, type Records } from "./index.ts";
import {createScreenMenu} from "./hud-menu.ts";
import {projectEvenInput, safeTraceError, type HudTraceSink} from "./hud-trace.ts";
import {buildHudVisual} from "./hud-visual.ts";

export type HudGesture = "click" | "up" | "down" | "double";
export type HudDrafts = Record<string, Record<string, unknown>>;
export type HudAction = Parameters<typeof applyAction>[2];
export type HudTarget = { id: string; label: string; action?: HudAction; screenId?: string; hint?: string; confirm?: boolean };

export function timerButtonLabel(remaining: number, duration: number, running: boolean, hasStarted = remaining < duration): string {
  return remaining <= 0 ? "Finished" : running ? "Pause" : hasStarted ? "Resume" : "Start";
}

/** Official EvenHubEvent envelopes; preserve numeric zero (CLICK_EVENT).
 * Missing type is a legacy protobuf click only for captured text/list events.
 * A source-only system touch is also a protobuf-default single click.
 * Empty system/lifecycle/audio events must never mutate an app.
 */
export function decodeEvenGesture(event: unknown): HudGesture | null {
  if (!event || typeof event !== "object") return null;
  const envelope = event as Record<string, unknown>;
  for (const channel of ["textEvent", "listEvent", "sysEvent"]) {
    const item = envelope[channel];
    if (!item || typeof item !== "object") continue;
    const raw = (item as Record<string, unknown>).eventType;
    if (raw === undefined || raw === null) {
      const original = envelope.jsonData;
      // The SDK may normalize an unknown enum to undefined. That is not the
      // same as protobuf's genuinely omitted zero-valued text/list click.
      if (original && typeof original === "object" && Object.entries(original).some(([key, value]) =>
        key.replaceAll("_", "").toLowerCase() === "eventtype" && value != null && value !== 0 &&
        value !== "0" && value !== "CLICK_EVENT" && value !== "CLICK")) return null;
      if (channel === "sysEvent") {
        const system = item as Record<string, unknown>;
        // Official EventSourceType: 1 glasses right, 2 ring, 3 glasses left.
        // No fallback for empty/lifecycle/IMU or dummy-source system events.
        if (![1, 2, 3].includes(system.eventSource as number) || system.imuData != null) return null;
      }
      return "click";
    }
    const normalized = typeof raw === "string" ? raw.toUpperCase().replace(/_EVENT$/, "") : raw;
    if (normalized === 0 || normalized === "0" || normalized === "CLICK") return "click";
    if (normalized === 1 || normalized === "1" || normalized === "SCROLL_TOP") return "up";
    if (normalized === 2 || normalized === "2" || normalized === "SCROLL_BOTTOM") return "down";
    if (normalized === 3 || normalized === "3" || normalized === "DOUBLE_CLICK") return "double";
  }
  return null;
}

function saveDraft(spec: AppSpec, block: AppSpec["screens"][number]["blocks"][number], draft?: Record<string, unknown>): HudAction | undefined {
  if (!draft) return;
  const fields = block.type === "form" ? block.fields : spec.collections?.find(c => c.id === block.collectionId)?.fields;
  if (!fields) return;
  const values = Object.fromEntries(fields.map(field => {
    const value = draft[field.key];
    return [field.key, field.type === "number" && typeof value === "string" && value.trim() !== "" ? Number(value) : value];
  }));
  if (fields.some(f => values[f.key] === undefined || (f.type === "number" && (typeof values[f.key] !== "number" || !Number.isFinite(values[f.key]))))) return;
  return block.type === "form"
    ? { action: "submit", blockId: block.id, values: values as HudAction["values"] }
    : { action: "recordCreate", collectionId: block.collectionId, values: values as HudAction["values"] };
}

export function hudTargets(spec: AppSpec, records: Records, screenId: string, drafts: HudDrafts = {}, now = Date.now()): HudTarget[] {
  const screen = spec.screens.find(s => s.id === screenId) ?? spec.screens[0];
  const targets: HudTarget[] = [];
  for (const block of screen?.blocks ?? []) {
    if (!isVisible(block, records)) continue;
    const b = block.id;
    if (block.type === "counter") {
      targets.push({ id: `${b}:increment`, label: `${block.label} +`, action: { blockId: b, action: "increment" } });
      targets.push({ id: `${b}:decrement`, label: `${block.label} -`, action: { blockId: b, action: "decrement" } });
    } else if (block.type === "timer") {
      const remaining = getBlockValue(block, records, now, spec);
      const running = records[b]?.startedAt != null && remaining > 0;
      const label = block.label.replace(/^(start|pause|resume|reset)\s+/i, "");
      targets.push({ id: `${b}:toggle`, label: `${timerButtonLabel(remaining, block.duration!, running, records[b]?.hasStarted)} ${label}`,
        action: remaining > 0 ? { blockId: b, action: running ? "pause" : "start" } : undefined,
        hint: "Finished. Select Reset to restore duration and stop." });
      targets.push({id: `${b}:reset`, label: `Reset ${label}`, action: {blockId: b, action: "reset"}, confirm: true});
    } else if (block.type === "navigation") {
      targets.push({ id: b, label: block.label, screenId: block.target });
    } else if (block.type === "checklist") {
      (block.items ?? []).forEach((label, index) => targets.push({ id: `${b}:${index}`, label, action: { blockId: b, action: "toggle", index } }));
    } else if (block.type === "form" || block.type === "recordForm") {
      const action = saveDraft(spec, block, drafts[b]);
      targets.push({ id: `${b}:save`, label: `Save ${block.label}${action ? "" : " [phone]"}`, action,
        hint: "Enter valid fields on the companion, then click Save here. No glasses keyboard is available." });
    } else if (block.type === "collectionList") {
      const result = queryCollection(spec, records, block, now);
      const query = records.__manifestQueries?.[b] ?? {};
      if (result.page > 1) targets.push({ id: `${b}:previous`, label: `${block.label}: previous page`, action: { action: "query", blockId: b, query: { ...query, page: result.page - 1 } } });
      if (result.page < result.pageCount) targets.push({ id: `${b}:next`, label: `${block.label}: next page`, action: { action: "query", blockId: b, query: { ...query, page: result.page + 1 } } });
    }
  }
  if (canUndo(records)) targets.push({ id: "__undo", label: "Undo last action", action: { action: "undo" } });
  return targets;
}

/** Shared by Studio and the independently exported source, without SDK or UI dependencies. */
export function createHudController(options: {
  spec: () => AppSpec;
  records: () => Records;
  drafts?: () => HudDrafts;
  clearDraft?: (blockId: string) => void;
  execute: (action: HudAction) => Promise<unknown> | unknown;
  changed: () => void;
  exit: () => Promise<unknown> | unknown;
  now?: () => number;
  trace?: HudTraceSink;
}) {
  let screenId = options.spec().screens[0]!.id, focus = 0, busy = false, notice = "";
  let tail = Promise.resolve(), pending = 0, closing = false, suspended = false;
  let confirmation: {id: string; until: number} | undefined;
  const pendingSaves = new Set<string>();
  let overflowCursor=0;
  const now = () => options.now?.() ?? Date.now();
  const screen = () => options.spec().screens.find(s => s.id === screenId) ?? options.spec().screens[0]!;
  const targets = () => hudTargets(options.spec(), options.records(), screen().id, options.drafts?.(), now());
  const selected = () => { const list = targets(); focus = Math.max(0, Math.min(focus, list.length - 1)); return list[focus]; };
  const selectScreen = (id: string) => {
    if (!options.spec().screens.some(s => s.id === id)) return;
    screenId = id; focus = 0; notice = ""; confirmation = undefined;
    options.trace?.("selection.screen", {screenId, targetId: selected()?.id});
    options.changed();
  };
  const view = () => {
    const target = selected();
    const spec = options.spec();
    const body = renderScreen(spec, options.records(), screen().id, now()).split("\n").slice(2);
    const block = screen().blocks.find(b => b.id === target?.action?.blockId);
    const valueIndex = block ? body.findIndex(line => line.startsWith(`${block.label}:`)) : -1;
    if (valueIndex > 3) body.unshift(body.splice(valueIndex, 1)[0]!);
    const controls = targets();
    if (controls[focus + 1]) body.push(`Next: ${controls[focus + 1]!.label}`);
    if (notice) body.unshift(`! ${notice}`);
    else if (pending) body.unshift(closing ? "Finishing saves before system exit" : `Saving (${pending} accepted)`);
    const footer = `Click: act  Up/Down: next  Dbl: ${screen().id === spec.screens[0]!.id ? "exit" : "home"}`;
    const lines = [`${screen().title.toUpperCase()} ${spec.screens.findIndex(s=>s.id===screen().id)+1}/${spec.screens.length}`,
      `> ${target ? `${focus+1}/${controls.length} ${target.label}` : "Read only - swipe screens"}`, ...body.slice(0, 6), footer];
    const text = lines.map(line => line.length > 44 ? line.slice(0, 41) + "..." : line).join("\n");
    const visual=buildHudVisual(spec,options.records(),screen().id,{now:now(),focusLabel:target?.label,
      focusBlockId:target?.action?.blockId,focusIndex:focus,focusCount:controls.length,
      focusItemIndex:target?.action?.index,
      notice:notice||(pending?(closing?"Finishing saves before exit":`Saving (${pending} accepted)`):"")});
    return { screenId: screen().id, focus, focusLabel: target?.label, text, visual, busy, notice, pending, closing, suspended };
  };
  function enqueue(operation: () => Promise<void>) {
    pending++; busy = true; options.changed();
    const job = tail.then(operation).catch(error => {
      notice = error instanceof Error ? error.message : "Action failed. Review on companion.";
    }).finally(() => { pending--; busy = pending > 0; options.changed(); });
    tail = job;
    return job;
  }
  async function gesture(kind: HudGesture) {
    const spec = options.spec();
    options.trace?.("input.normalized", {gesture: kind, screenId: screen().id, targetId: selected()?.id});
    if (closing || suspended) {
      notice = closing ? "Exit pending/ended. Reconnect to continue." : "Session ended. Reconnect to continue.";
      options.trace?.("dispatch.skipped", {reason: "closed"});
      options.changed(); return;
    }
    if (kind === "up" || kind === "down") {
      notice = ""; confirmation = undefined;
      const list = targets(), delta = kind === "down" ? 1 : -1;
      if (focus + delta >= 0 && focus + delta < list.length) { focus += delta; options.changed(); }
      else {
        const index = spec.screens.findIndex(s => s.id === screen().id);
        selectScreen(spec.screens[(index + delta + spec.screens.length) % spec.screens.length]!.id);
      }
      options.trace?.("selection.focus", {screenId: screen().id, targetId: selected()?.id});
      return;
    }
    if (kind === "double") {
      if (screen().id !== spec.screens[0]!.id) selectScreen(spec.screens[0]!.id);
      else {
        closing = true; confirmation = undefined;
        notice = "Finishing saves before system exit";
        // The official root contract requires the system mode-1 confirmation,
        // not a custom replacement or silent mode-0 shutdown.
        return enqueue(async () => {
          try {
            const result = await options.exit();
            if (result === "preview") {
              closing = false;
              notice = "Browser preview: no native app to exit.";
              return;
            }
            if (result === false) throw new Error("System exit rejected. Reconnect.");
            notice = "System exit requested. Reconnect to continue.";
          } catch { notice = "System exit failed. Reconnect on companion."; }
        });
      }
      return;
    }
    if (pending >= 32) {
      notice = "Queue full. Input not accepted; retry later.";
      options.trace?.("dispatch.skipped", {reason: "queue_full"}); options.changed(); return;
    }
    const target = selected();
    if (target?.screenId) { selectScreen(target.screenId); return; }
    if (!target?.action) {
      notice = target?.hint ?? "Read-only view. Swipe to another screen.";
      options.trace?.("dispatch.skipped", {reason: "read_only", targetId: target?.id});
      options.changed(); return;
    }
    if (target.confirm && (confirmation?.id !== target.id || now() > confirmation.until)) {
      confirmation = {id: target.id, until: now() + 5000};
      const duration = spec.screens.flatMap(s => s.blocks).find(b => b.id === target.action?.blockId)?.duration ?? 0;
      notice = `Reset to ${Math.floor(duration/60)}:${String(duration%60).padStart(2,"0")}, stopped? Click again`;
      options.changed(); return;
    }
    confirmation = undefined;
    const targetScreen = screen().id;
    const capturedAction = structuredClone(target.action);
    const draftSnapshot = target.id.endsWith(":save") ? JSON.stringify(options.drafts?.()[target.id.slice(0,-5)]) : undefined;
    const saveKey = target.id.endsWith(":save") ? JSON.stringify(capturedAction) : undefined;
    if (saveKey && pendingSaves.has(saveKey)) {
      notice = "This Save is already queued.";
      options.trace?.("dispatch.skipped", {reason: "duplicate"}); options.changed(); return;
    }
    if (saveKey) pendingSaves.add(saveKey);
    const actionId = globalThis.crypto.randomUUID();
    notice = "";
    options.trace?.("dispatch.queued", {targetId: target.id, count: pending + 1});
    return enqueue(async () => {
    // Toggle semantics are resolved against the latest committed state, but
    // selection and form values belong to the actual input at acceptance.
    const action = target.id.endsWith(":toggle")
      ? hudTargets(options.spec(), options.records(), targetScreen, options.drafts?.(), now()).find(t=>t.id===target.id)?.action
      : capturedAction;
    if (!action) {
      notice = "Control changed; input not applied. Review.";
      options.trace?.("dispatch.skipped", {reason: "read_only", targetId: target.id});
      if (saveKey) pendingSaves.delete(saveKey);
      return;
    }
    const numericState = () => {
      const block = spec.screens.flatMap(s => s.blocks).find(b => b.id === target.action?.blockId);
      let value: unknown;
      try { value = block ? getBlockValue(block, options.records(), now(), spec) : undefined; }
      catch { /* Diagnostics must not prevent a real action. */ }
      const collections = options.records().__manifestCollections ?? {};
      return {value: typeof value === "number" && Number.isFinite(value) ? value : undefined,
        recordCount: Object.values(collections).reduce<number>((n, rows) => n + (Array.isArray(rows) ? rows.length : 0), 0)};
    };
    const before = numericState();
    options.trace?.("dispatch.started", {targetId: target.id, action: action.action,
      blockId: action.blockId, collectionId: action.collectionId,
      beforeValue: before.value, beforeRecordCount: before.recordCount});
    try {
      await options.execute({ ...action, actionId });
      const after = numericState();
      options.trace?.("dispatch.complete", {targetId: target.id, result: "accepted",
        beforeValue: before.value, afterValue: after.value,
        beforeRecordCount: before.recordCount, afterRecordCount: after.recordCount});
      if (draftSnapshot !== undefined && draftSnapshot === JSON.stringify(options.drafts?.()[target.id.slice(0,-5)]))
        options.clearDraft?.(target.id.slice(0, -5));
      // Keep focus on this semantic control when Undo/query targets appear.
      if (screen().id === targetScreen && selected()?.id === target.id) {
        const index = targets().findIndex(t => t.id === target.id);
        focus = Math.max(0, index);
      }
    } catch (error) {
      options.trace?.("dispatch.error", {targetId: target.id, ...safeTraceError(error)});
      notice = error instanceof Error ? error.message : "Action not saved. Retry on companion.";
    } finally { if (saveKey) pendingSaves.delete(saveKey); }
    });
  }
  function menuItem(itemID: number) {
    if (!Number.isInteger(itemID) || itemID <= 0 || itemID > 0xffffffff) return false;
    if(closing||suspended){options.trace?.("menu.selection",{itemID,result:"closed"});return false;}
    const menu=createScreenMenu(options.spec());
    const direct=menu.screenByItemId.get(itemID);
    if(direct){overflowCursor=0;confirmation=undefined;selectScreen(direct);
      options.trace?.("menu.selection",{itemID,screenId:direct,result:"selected"});return true;}
    if(itemID===menu.moreItemId && menu.overflowScreenIds.length){
      const target=menu.overflowScreenIds[overflowCursor++%menu.overflowScreenIds.length]!;
      confirmation=undefined;selectScreen(target);
      options.trace?.("menu.overflow",{itemID,screenId:target,count:menu.overflowScreenIds.length});
      return true;
    }
    options.trace?.("menu.selection",{itemID,result:"unknown"});return false;
  }
  return {
    view, selectScreen, gesture,
    settled:()=>tail,
    menuItem,
    suspend() { suspended = true; confirmation = undefined; notice = "Session ended. Reconnect to continue."; options.changed(); },
    resume() { suspended = false; closing = false; confirmation = undefined; notice = ""; options.changed(); },
    async event(event: unknown) {
      const projection = projectEvenInput(event);
      if (projection) options.trace?.("sdk.received", projection);
      const menuClick=(event as {menuItemClickEvent?:{itemID?:unknown}}|null)?.menuItemClickEvent?.itemID;
      if(typeof menuClick==="number") return menuItem(menuClick);
      const kind = decodeEvenGesture(event);
      if (kind) await gesture(kind);
      else if (projection) options.trace?.("input.ignored", {reason: "unknown_event"});
      return kind !== null;
    },
  };
}
