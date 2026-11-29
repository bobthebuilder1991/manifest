/** Bounded in-memory diagnostic metadata. Never accepts whole records or raw payloads. */
export type HudTraceSink = (stage: string, data?: Record<string, unknown>) => void;
const idKeys = new Set(["screenId", "targetId", "blockId", "collectionId", "action"]);
const flagKeys = new Set(["registered", "rawHookCurrent", "bridgeMatches", "sdkSubscription", "running", "changed"]);
const numericKeys = new Set(["containerID", "eventSource", "beforeValue", "afterValue", "beforeRecordCount",
  "afterRecordCount", "httpStatus", "version", "characters", "count", "itemID"]);
const enumStrings = new Set(["absent", "null", "unknown", "string", "array", "object", "number", "boolean",
  "undefined", "click", "up", "down", "double", "ignored", "busy", "read_only", "saved", "accepted", "queue_full", "closed", "duplicate",
  "rejected", "pending", "attached", "detached", "unavailable", "server", "local", "standalone",
  "Error", "TypeError", "AbortError", "ApiError", "NetworkError", "other", "aborted", "request_failed",
  "unexpected", "evenHubEvent", "ListenEvenAppData", "textEvent", "listEvent", "sysEvent", "unknown_event",
  "CLICK_EVENT", "SCROLL_TOP_EVENT", "SCROLL_BOTTOM_EVENT", "DOUBLE_CLICK_EVENT",
  "LONG_PRESS_EVENT", "LONG_PRESS_RELEASE_EVENT", "CLICK", "SCROLL_TOP", "SCROLL_BOTTOM", "DOUBLE_CLICK",
  "menuItemClickEvent"]);
const enumKeys = new Set(["gesture", "result", "mode", "errorName", "errorCategory", "reason", "method",
  "channel", "eventType", "rawType", "eventTypeKind", "payloadKind"]);
const shapeKeys = ["method", "type", "data", "payload", "jsonData", "textEvent", "listEvent", "sysEvent",
  "eventType", "eventSource", "containerID", "containerName", "imuData", "audioEvent",
  "menuItemClickEvent", "itemID"];
function safeShape(value: unknown): string {
  if (Array.isArray(value)) return "array";
  if (!value || typeof value !== "object") return value === null ? "null" : typeof value;
  const keys = Object.keys(value);
  return "object:" + keys.filter(k => shapeKeys.includes(k)).join(",") +
    (keys.some(k => !shapeKeys.includes(k)) ? ",[other keys redacted]" : "");
}
export function projectEvenInput(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    if (value.length > 16384) return null;
    try { value = JSON.parse(value); } catch { return null; }
  }
  if (!value || typeof value !== "object") return null;
  const root = value as Record<string, unknown>;
  let body: unknown = root.method === "evenHubEvent" ? root.data ?? root.payload : value;
  let channel: unknown, payload: unknown;
  if (Array.isArray(body)) [channel, payload] = body;
  else if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    if(record.menuItemClickEvent && typeof record.menuItemClickEvent==="object"){
      const item=record.menuItemClickEvent as Record<string,unknown>;
      return {...(root.method==="evenHubEvent"?{method:"evenHubEvent"}:{}),channel:"menuItemClickEvent",
        rawType:"menuItemClickEvent",itemID:typeof item.itemID==="number"&&Number.isInteger(item.itemID)&&item.itemID>0&&item.itemID<=0xffffffff?item.itemID:undefined,
        rootShape:safeShape(value),payloadShape:safeShape(item)};
    }
    channel = ["textEvent", "listEvent", "sysEvent"].find(k => record[k] && typeof record[k] === "object");
    if (channel) payload = record[channel as string];
    else { channel = record.type; payload = record.jsonData ?? record.data; }
  }
  if(channel==="menuItemClickEvent"){
    const item=payload&&typeof payload==="object"?payload as Record<string,unknown>:{};
    const itemID=item.itemID;
    return {...(root.method==="evenHubEvent"?{method:"evenHubEvent"}:{}),channel:"menuItemClickEvent",
      rawType:"menuItemClickEvent",itemID:typeof itemID==="number"&&Number.isInteger(itemID)&&itemID>0&&itemID<=0xffffffff?itemID:undefined,
      rootShape:safeShape(value),payloadShape:safeShape(payload)};
  }
  if (!["textEvent", "listEvent", "sysEvent"].includes(String(channel))) return null;
  const item = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const raw = item.eventType;
  return {
    ...(root.method === "evenHubEvent" ? {method: "evenHubEvent"} : {}),
    channel, rawType: typeof root.type === "string" && enumStrings.has(root.type) ? root.type : "unknown",
    eventType: raw === undefined ? "absent" : raw === null ? "null" :
      typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= 255 ? raw :
      typeof raw === "string" && enumStrings.has(raw) ? raw : "unknown",
    eventTypeKind: raw === null ? "null" : typeof raw,
    eventSource: typeof item.eventSource === "number" ? item.eventSource : undefined,
    containerID: typeof item.containerID === "number" ? item.containerID : undefined,
    // Shapes contain allowlisted field NAMES only, never data values.
    rootShape: safeShape(value), payloadShape: safeShape(payload),
  };
}
export function safeTraceError(error: unknown): Record<string, unknown> {
  const e = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const status = typeof e.status === "number" ? e.status : undefined;
  return {
    errorName: typeof e.name === "string" && enumStrings.has(e.name) ? e.name : "other",
    ...(status !== undefined ? {httpStatus: status} : {}),
    errorCategory: e.name === "AbortError" ? "aborted" : status !== undefined ? "request_failed" : "unexpected",
  };
}
export function createHudTrace(limit = 150) {
  let sequence = 0;
  const start = Date.now();
  const entries: Record<string, unknown>[] = [];
  const listeners = new Set<() => void>();
  const add: HudTraceSink = (stage, data = {}) => {
    if (!/^(transport|sdk|input|selection|dispatch|persistence|hud|subscription|capture|menu)\.[a-z_]+$/.test(stage)) return;
    const safe: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
      if (idKeys.has(key) && typeof value === "string" && /^[a-z0-9_:.-]{1,96}$/i.test(value)) safe[key] = value;
      else if (flagKeys.has(key) && typeof value === "boolean") safe[key] = value;
      else if (numericKeys.has(key) && typeof value === "number" && Number.isFinite(value)) safe[key] = value;
      else if (enumKeys.has(key) && (typeof value === "boolean" || value === null ||
        typeof value === "number" && Number.isFinite(value) ||
        typeof value === "string" && enumStrings.has(value))) safe[key] = value;
      else if (["rootShape", "payloadShape"].includes(key) && typeof value === "string" &&
        /^(array|null|undefined|object(?::[a-zA-Z,\[\] ]*)?)$/.test(value) && value.length < 300) safe[key] = value;
    }
    entries.push({sequence: ++sequence, ms: Date.now() - start, stage, ...safe});
    if (entries.length > Math.max(1, Math.min(limit, 300))) entries.shift();
    for (const listener of listeners) { try { listener(); } catch { /* Diagnostics are nonessential. */ } }
  };
  return {add, json: () => JSON.stringify(entries, null, 2),
    clear() {entries.length = 0; for (const listener of listeners) listener();},
    subscribe(listener: () => void) {listeners.add(listener); listener(); return () => {listeners.delete(listener);};},
  };
}

/** Observe the SDK's documented host entrypoint; always forward once, unchanged. */
export function observeEvenTransport(scope: object, trace?: HudTraceSink) {
  const host = scope as {_listenEvenAppMessage?: (...args: unknown[]) => unknown};
  const original = host._listenEvenAppMessage;
  if (typeof original !== "function") {
    trace?.("subscription.transport", {result: "unavailable"});
    return {current: () => false, stop() {}};
  }
  let active = true;
  const wrapper = function(this: unknown, ...args: unknown[]) {
    try {
      const projection = projectEvenInput(args[0]);
      if (active && projection) trace?.("transport.received", projection);
    } catch { /* An observer must never prevent delivery to the real SDK. */ }
    return original.apply(this, args);
  };
  try { host._listenEvenAppMessage = wrapper; }
  catch { return {current: () => false, stop() {}}; }
  trace?.("subscription.transport", {result: "attached"});
  return {
    current: () => active && host._listenEvenAppMessage === wrapper,
    stop() {
      if (!active) return;
      active = false;
      if (host._listenEvenAppMessage === wrapper) host._listenEvenAppMessage = original;
      trace?.("subscription.transport", {result: "detached"});
    },
  };
}
