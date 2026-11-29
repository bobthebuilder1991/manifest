export {HubIntentSchema,groundedHubIntent,createHubGate,type HubIntent} from "./hub-session.ts";
export { openCaptureSession, capturePage, capturePageWithMenu, INPUT_CONTAINER_ID, DISPLAY_CONTAINER_ID } from "./even-capture.ts";
export type { CaptureDiagnostic, CaptureSession, CaptureHost } from "./even-capture.ts";
export {createHudTrace, projectEvenInput, observeEvenTransport, safeTraceError} from "./hud-trace.ts";
export type {HudTraceSink} from "./hud-trace.ts";
import { z } from "zod";
import { ConditionSchema, QueryStateSchema, SortSchema, TimeZoneSchema, DateValueSchema, DateTimeValueSchema, conditionErrors, matchesCondition, selectRows, localDate, type QueryState } from "./collection-query.ts";
export {RuntimeCommandPlanSchema,RuntimePlannerActionSchema,RuntimeCommandClarification,RuntimeCommandPlanningError,interpretRuntimeCommand,runtimeSemanticFocus,semanticLanguageInstructions,runtimePlanningInstructions,validateRuntimeCommandPlan,executeRuntimeCommand} from "./runtime-command.ts";
export type {RuntimeCommandMode,RuntimeCommandPlan} from "./runtime-command.ts";
export {CalendarStepSchema,calendarStepDetails,calendarInstant,validTimeZone,formatCalendarHud} from "./calendar-intent.ts";
export { ConditionSchema, QueryStateSchema, TimeZoneSchema, DateValueSchema, DateTimeValueSchema, localDate };
export type { QueryState, QueryCondition } from "./collection-query.ts";
export { decodeEvenGesture, hudTargets, createHudController, timerButtonLabel } from "./hud-interaction.ts";
export type { HudGesture, HudDrafts, HudAction, HudTarget } from "./hud-interaction.ts";
export {createScreenMenu, truncateMenuName, MAX_CONTEXT_MENU_ITEMS} from "./hud-menu.ts";
export type {ManifestMenu, ManifestMenuItem} from "./hud-menu.ts";
export {hasEvenHost} from "./even-host.ts";
export {buildHudVisual,visualFromText} from "./hud-visual.ts";
export type {HudVisual,HudVisualOptions} from "./hud-visual.ts";
export { createPresentationController, normalizePresentation, presentationLines, presentationExpired, eventTime, eventDate, eventDuration } from "./semantic-presentation.ts";
export type { SemanticPresentation, SemanticView, PresentationEvent } from "./semantic-presentation.ts";
export { renderSemanticPresentation } from "./semantic-visual.ts";
export { calendarPresentationModel, presentationForScreen } from "./semantic-adapter.ts";
export type { CalendarPresentationData } from "./semantic-adapter.ts";
export { connectedScreens, createConnectedCalendar, displaySpec } from "./connected-calendar.ts";
export type { ConnectedCalendarRead, CalendarReadRange } from "./connected-calendar.ts";

const key = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/).refine(v => !["__proto__", "constructor", "prototype"].includes(v), "Reserved identifier");
const finite = z.number().finite().min(-1e12).max(1e12);
const scalar = z.union([z.string().max(500), finite, z.boolean(), z.null()]);
const condition = ConditionSchema;
const CollectionFieldSchema = z.object({
  key, label: z.string().min(1).max(40),
  type: z.enum(["text", "number", "boolean", "date", "datetime", "enum", "relation"]),
  targetCollection: key.optional(), multiple: z.boolean().optional(),
  options: z.array(z.object({ value:z.string().min(1).max(80), label:z.string().min(1).max(40) }).strict()).min(1).max(30).optional(),
}).strict().superRefine((field, ctx) => {
  if (field.type === "relation" && !field.targetCollection) ctx.addIssue({ code: "custom", message: "A relation needs a targetCollection" });
  if (field.type !== "relation" && (field.targetCollection || field.multiple)) ctx.addIssue({ code: "custom", message: "Only relation fields can have relationship settings" });
  if (field.type === "enum" && !field.options) ctx.addIssue({ code:"custom",message:"Enum fields require stable options" });
  if (field.type !== "enum" && field.options) ctx.addIssue({ code:"custom",message:"Only enum fields have options" });
  if (field.options && new Set(field.options.map(option=>option.value)).size!==field.options.length) ctx.addIssue({code:"custom",message:"Enum values must be unique"});
});
export const CollectionSchema = z.object({
  id: key, label: z.string().min(1).max(40),
  fields: z.array(CollectionFieldSchema).min(1).max(12),
  predicates: z.array(z.object({
    id: key, label: z.string().min(1).max(60), condition: ConditionSchema,
  }).strict()).max(12).optional(),
}).strict();

export const BlockSchema = z.object({
  id: key, type: z.enum(["text", "counter", "timer", "checklist", "form", "calculation", "navigation", "collectionList", "recordForm", "aggregate"]),
  label: z.string().min(1).max(40),
  text: z.string().max(180).optional(),
  initial: finite.optional(), step: finite.optional(),
  duration: z.number().int().min(1).max(86400).optional(),
  items: z.array(z.string().min(1).max(40)).max(6).optional(),
  fields: z.array(z.object({ key, label: z.string().min(1).max(30), type: z.enum(["text", "number"]) }).strict()).min(1).max(4).optional(),
  operation: z.enum(["sum", "difference", "product", "quotient", "average", "rate_per_minute"]).optional(),
  operands: z.array(key).min(1).max(8).optional(),
  durationSource: key.optional(),
  target: key.optional(),
  visibleWhen: z.object({ key, operator: z.enum(["eq", "gt", "lt"]), value: scalar }).strict().optional(),
  collectionId: key.optional(),
  predicateId: key.optional(),
  displayFields: z.array(key).max(4).optional(),
  groupBy: key.optional(),
  aggregate: z.enum(["count", "sum", "average", "min", "max", "percent"]).optional(),
  aggregateField: key.optional(),
  filter: condition.optional(),
  filters:z.array(condition).max(12).optional(),
  searchable:z.boolean().optional(),
  searchFields:z.array(key).max(12).optional(),
  filterFields:z.array(key).max(12).optional(),
  sort:SortSchema.optional(),
  pageSize:z.number().int().min(1).max(50).optional(),
}).strict().superRefine((b, ctx) => {
  const required: Record<string, string[]> = {
    text: ["text"], timer: ["duration"], checklist: ["items"], form: ["fields"],
    calculation: ["operation", "operands"], navigation: ["target"],
    collectionList: ["collectionId"], recordForm: ["collectionId"], aggregate: ["collectionId", "aggregate"],
  };
  for (const field of required[b.type] ?? []) {
    if ((b as Record<string, unknown>)[field] === undefined)
      ctx.addIssue({ code: "custom", message: `${b.type} requires ${field}`, path: [field] });
  }
  if (b.type === "calculation" && b.operation === "rate_per_minute" && !b.durationSource)
    ctx.addIssue({ code: "custom", message: "rate_per_minute requires durationSource", path: ["durationSource"] });
  if (b.type !== "calculation" && b.durationSource)
    ctx.addIssue({ code: "custom", message: "durationSource is only valid on calculations", path: ["durationSource"] });
});

export const RuleSchema = z.object({
  id: key,
  event: z.enum(["record.created", "record.updated", "record.deleted", "timer.completed"]),
  collectionId: key.optional(), blockId: key.optional(),
  when: condition.optional(),
  effect: z.enum(["warning","createRecord"]),
  message: z.string().min(1).max(120).optional(),
  targetCollection:key.optional(),
  values:z.record(key,z.object({
    source:z.enum(["literal","event","block","today","now"]),
    value:scalar.optional(), field:key.optional(), blockId:key.optional(),
  }).strict()).optional(),
  oncePerRecord:z.boolean().optional(),
}).strict().superRefine((rule, ctx) => {
  const recordEvent = rule.event.startsWith("record.");
  if (recordEvent && !rule.collectionId) ctx.addIssue({ code: "custom", message: "Record rules require collectionId" });
  if (!recordEvent && !rule.blockId) ctx.addIssue({ code: "custom", message: "Timer rules require blockId" });
  if (recordEvent && rule.blockId) ctx.addIssue({ code: "custom", message: "Record rules cannot target a timer block" });
  if (!recordEvent && (rule.collectionId || rule.when)) ctx.addIssue({ code: "custom", message: "Timer rules cannot target a collection or record condition" });
  if(rule.effect==="warning"&&!rule.message)ctx.addIssue({code:"custom",message:"Warning rules require a message"});
  if(rule.effect==="createRecord"&&(!rule.targetCollection||!rule.values))ctx.addIssue({code:"custom",message:"createRecord requires targetCollection and mapped values"});
  if(rule.effect==="createRecord"&&rule.event==="record.deleted")ctx.addIssue({code:"custom",message:"Record creation from deleted records is not supported"});
});

export const AppSpecSchema = z.object({
  schemaVersion: z.union([z.literal(1), z.literal(2)]),
  name: z.string().min(1).max(40), description: z.string().min(1).max(240),
  category: z.enum(["Productivity", "Lifestyle", "Work", "Wellness", "Utilities"]),
  screens: z.array(z.object({ id: key, title: z.string().min(1).max(32), blocks: z.array(BlockSchema).min(1).max(4) }).strict()).min(1).max(16),
  permissions: z.array(z.enum(["calendar.read", "calendar.write"])).max(2),
  timeZone:TimeZoneSchema.optional(),
  collections: z.array(CollectionSchema).max(12).optional(),
  rules: z.array(RuleSchema).max(32).optional(),
  migrations: z.array(z.object({
    fromCollection: key, toCollection: key,
    fields: z.record(key, key).optional(),
  }).strict()).max(12).optional(),
}).strict().superRefine((spec, ctx) => {
  const ids = new Set<string>();
  const screenIds = new Set(spec.screens.map(s => s.id));
  const collectionIds = new Set((spec.collections ?? []).map(c => c.id));
  const blocks = spec.screens.flatMap(s => s.blocks);
  const blockById = new Map(blocks.map(b => [b.id, b]));
  for (const s of spec.screens) {
    if (ids.has(s.id)) ctx.addIssue({ code: "custom", message: `Duplicate id ${s.id}` });
    ids.add(s.id);
    for (const b of s.blocks) {
      if (ids.has(b.id)) ctx.addIssue({ code: "custom", message: `Duplicate id ${b.id}` });
      ids.add(b.id);
      if (b.target && !screenIds.has(b.target)) ctx.addIssue({ code: "custom", message: `Unknown target ${b.target}` });
    }
  }
  for (const collection of spec.collections ?? []) {
    if (ids.has(collection.id)) ctx.addIssue({ code: "custom", message: `Duplicate id ${collection.id}` });
    ids.add(collection.id);
    const fieldKeys = collection.fields.map(f => f.key);
    if (new Set(fieldKeys).size !== fieldKeys.length) ctx.addIssue({ code: "custom", message: `Duplicate field in collection ${collection.id}` });
    const predicateIds = (collection.predicates??[]).map(p=>p.id);
    if(new Set(predicateIds).size!==predicateIds.length)ctx.addIssue({code:"custom",message:`Duplicate predicate in ${collection.id}`});
    for(const predicate of collection.predicates??[])
      for(const message of conditionErrors(predicate.condition,collection.fields))
        ctx.addIssue({code:"custom",message:`${collection.id}.${predicate.id}: ${message}`});
    for (const field of collection.fields) {
      if (field.type === "relation" && !collectionIds.has(field.targetCollection!))
        ctx.addIssue({ code: "custom", message: `Unknown relationship target ${field.targetCollection}` });
    }
  }
  const collectionById = new Map((spec.collections ?? []).map(c => [c.id, c]));
  for (const b of blocks) {
    if (b.collectionId && !collectionIds.has(b.collectionId)) ctx.addIssue({ code: "custom", message: `Unknown collection ${b.collectionId}` });
    if (b.displayFields?.some(f => !collectionById.get(b.collectionId!)?.fields.some(field => field.key === f)))
      ctx.addIssue({ code: "custom", message: `Unknown display field in ${b.id}` });
    if (b.groupBy && !collectionById.get(b.collectionId!)?.fields.some(f => f.key === b.groupBy))
      ctx.addIssue({ code: "custom", message: `Unknown group field in ${b.id}` });
    if (b.aggregateField && !collectionById.get(b.collectionId!)?.fields.some(f => f.key === b.aggregateField && f.type === "number"))
      ctx.addIssue({ code: "custom", message: `Aggregate ${b.id} requires a numeric field` });
    const fields=collectionById.get(b.collectionId!)?.fields??[];
    if(b.predicateId){
      const predicate=collectionById.get(b.collectionId!)?.predicates?.find(p=>p.id===b.predicateId);
      if(!predicate||!["collectionList","aggregate"].includes(b.type))
        ctx.addIssue({code:"custom",message:`Unknown or inapplicable predicate in ${b.id}`});
      if(predicate)for(const filter of [...(b.filters??[]),...(b.filter?[b.filter]:[])]){
        const expected=predicate.condition;
        if(filter.field===expected.field&&(filter.operator!==expected.operator||
          filter.valueField!==expected.valueField||filter.value!==expected.value||filter.days!==expected.days))
          ctx.addIssue({code:"custom",message:`${b.id}: filter contradicts its declared semantic predicate ${predicate.id}`});
      }
    }
    for(const filter of [...(b.filters??[]),...(b.filter?[b.filter]:[])])
      for(const message of conditionErrors(filter,fields))ctx.addIssue({code:"custom",message:`${b.id}: ${message}`});
    for(const field of [...(b.searchFields??[]),...(b.filterFields??[]),...(b.sort?[b.sort.field]:[])])
      if(!fields.some(item=>item.key===field))ctx.addIssue({code:"custom",message:`Unknown query field "${field}" in ${b.id}`});
    if((b.searchable||b.searchFields||b.filterFields||b.sort||b.pageSize)&&b.type!=="collectionList")ctx.addIssue({code:"custom",message:"Query controls are only valid on collectionList blocks"});
    if (b.type === "aggregate" && ["sum", "average", "min", "max"].includes(b.aggregate!) && !b.aggregateField)
      ctx.addIssue({ code: "custom", message: `${b.aggregate} requires aggregateField`, path: ["aggregateField"] });
    if (b.type === "aggregate" && b.aggregate === "percent" && !b.filter && !b.filters?.length && !b.predicateId)
      ctx.addIssue({ code: "custom", message: "percent requires a filter", path: ["filter"] });
    if (b.type === "calculation" && b.operation === "rate_per_minute" && blockById.get(b.durationSource!)?.type !== "timer")
      ctx.addIssue({ code: "custom", message: "durationSource must reference a timer" });
  }
  const numeric = new Set(spec.screens.flatMap(s => s.blocks.flatMap(b =>
    b.type === "counter" || b.type === "calculation" || b.type === "aggregate" ? [b.id] :
    b.type === "form" ? (b.fields ?? []).filter(f => f.type === "number").map(f => f.key) : [])));
  const fieldIds = spec.screens.flatMap(s => s.blocks.flatMap(b => b.fields?.map(f => f.key) ?? []));
  if (new Set(fieldIds).size !== fieldIds.length || fieldIds.some(f => ids.has(f))) ctx.addIssue({ code: "custom", message: "Form keys must be globally unique and not overlap block/screen/collection IDs" });
  for (const s of spec.screens) for (const b of s.blocks) {
    if (b.type === "calculation" && b.operands?.some(k => !numeric.has(k))) ctx.addIssue({ code: "custom", message: `Calculation ${b.id} references unknown numeric input` });
    if (b.visibleWhen && ![...ids, ...fieldIds].includes(b.visibleWhen.key)) ctx.addIssue({ code: "custom", message: `Unknown condition key ${b.visibleWhen.key}` });
  }
  const ruleIds = new Set<string>();
  for (const rule of spec.rules ?? []) {
    if (ruleIds.has(rule.id)) ctx.addIssue({ code: "custom", message: `Duplicate rule ${rule.id}` });
    ruleIds.add(rule.id);
    if (rule.collectionId && !collectionIds.has(rule.collectionId)) ctx.addIssue({ code: "custom", message: `Unknown rule collection ${rule.collectionId}` });
    if (rule.blockId && blockById.get(rule.blockId)?.type !== "timer") ctx.addIssue({ code: "custom", message: `Unknown rule timer ${rule.blockId}` });
    if(rule.when)for(const message of conditionErrors(rule.when,collectionById.get(rule.collectionId!)?.fields??[]))ctx.addIssue({code:"custom",message});
    if(rule.effect==="createRecord"){
      const target=collectionById.get(rule.targetCollection!);
      if(!target)ctx.addIssue({code:"custom",message:"Unknown rule target collection"});
      if(rule.targetCollection===rule.collectionId)ctx.addIssue({code:"custom",message:"Rules cannot create in their own source collection"});
      for(const [field,mapping] of Object.entries(rule.values??{})){
        const targetField=target?.fields.find(item=>item.key===field);
        if(!targetField)ctx.addIssue({code:"custom",message:`Unknown mapped target field "${field}"`});
        if(mapping.source==="event"&&(!rule.collectionId||!mapping.field||!["id",...(collectionById.get(rule.collectionId)?.fields.map(item=>item.key)??[])].includes(mapping.field)))ctx.addIssue({code:"custom",message:"Invalid event source field"});
        if(mapping.source==="block"&&(!mapping.blockId||!blockById.has(mapping.blockId)))ctx.addIssue({code:"custom",message:"Unknown mapped source block"});
        if(mapping.source==="literal"&&mapping.value===undefined)ctx.addIssue({code:"custom",message:"Literal mapping requires value"});
        if(targetField&&mapping.source==="literal"){
          const value=mapping.value;
          const valid=targetField.type==="number"?typeof value==="number"
            :targetField.type==="boolean"?typeof value==="boolean"
            :targetField.type==="date"?value===""||DateValueSchema.safeParse(value).success
            :targetField.type==="datetime"?value===""||DateTimeValueSchema.safeParse(value).success
            :targetField.type==="enum"?targetField.options?.some(option=>option.value===value)
            :typeof value==="string";
          if(!valid)ctx.addIssue({code:"custom",message:`Invalid literal for rule target "${field}"`});
        }
        if(targetField&&mapping.source==="today"&&!["date","text"].includes(targetField.type))ctx.addIssue({code:"custom",message:"today maps only to date or text fields"});
        if(targetField&&mapping.source==="now"&&!["datetime","text"].includes(targetField.type))ctx.addIssue({code:"custom",message:"now maps only to datetime or text fields"});
        if(mapping.source==="block"){
          const block=blockById.get(mapping.blockId!);
          if(block&&(!["counter","timer","calculation","aggregate"].includes(block.type)||block.groupBy))ctx.addIssue({code:"custom",message:"Block mappings require a scalar numeric block"});
          if(targetField&&targetField.type!=="number")ctx.addIssue({code:"custom",message:"Numeric block mappings require a numeric target field"});
        }
      }
    }
  }
  for (const migration of spec.migrations ?? []) {
    if (!collectionIds.has(migration.toCollection)) ctx.addIssue({ code: "custom", message: `Unknown migration target ${migration.toCollection}` });
    for (const target of Object.values(migration.fields ?? {}))
      if (!collectionById.get(migration.toCollection)?.fields.some(f => f.key === target))
        ctx.addIssue({ code: "custom", message: `Unknown migration field ${target}` });
  }
});

export type AppSpec = z.infer<typeof AppSpecSchema>;
export type Block = z.infer<typeof BlockSchema>;
export type Collection = z.infer<typeof CollectionSchema>;
export type Records = Record<string, any>;
const collectionStoreKey = "__manifestCollections";
const runtimeMetaKey = "__manifestRuntime";
const maxUndo = 30;
const maxRows = 500;

export function migrateRecords(previous: AppSpec, next: AppSpec, records: Records): Records {
  const out = initializeRecords(next, structuredClone(records));
  const current = out[collectionStoreKey] as Record<string, Records[]>;
  for (const migration of next.migrations ?? []) {
    const from = records[collectionStoreKey]?.[migration.fromCollection];
    if (!Array.isArray(from)) continue;
    const sameCollection = migration.fromCollection === migration.toCollection;
    const to = sameCollection ? [] : [...(current[migration.toCollection] ?? [])];
    const existing = new Set(to.map(row => row.id));
    const fields = migration.fields ?? {};
    for (const row of from) {
      if (existing.has(row.id)) continue;
      const mapped = { ...row };
      for (const [oldKey, newKey] of Object.entries(fields)) {
        if (Object.hasOwn(row, oldKey) && !Object.hasOwn(mapped, newKey)) mapped[newKey] = row[oldKey];
      }
      to.push(mapped);
      existing.add(row.id);
    }
    if (to.length > maxRows) throw new Error(`A migrated collection can hold at most ${maxRows} records`);
    current[migration.toCollection] = to;
  }
  // Keep removed collections and fields in the JSON record store. If a later version
  // restores their stable IDs, their data remains available rather than being discarded.
  for (const collection of previous.collections ?? []) {
    if (!current[collection.id] && Array.isArray(records[collectionStoreKey]?.[collection.id]))
      current[collection.id] = structuredClone(records[collectionStoreKey][collection.id]);
  }
  return out;
}

export function initializeRecords(spec: AppSpec, records: Records = {}): Records {
  const out = { ...records };
  for (const b of spec.screens.flatMap(s => s.blocks)) {
    if (Object.hasOwn(out, b.id)) continue;
    if (b.type === "counter") out[b.id] = b.initial ?? 0;
    if (b.type === "timer") out[b.id] = { remaining: b.duration, startedAt: null };
    if (b.type === "checklist") out[b.id] = (b.items ?? []).map(() => false);
    if (b.type === "form") out[b.id] = {};
  }
  const store = out[collectionStoreKey] && typeof out[collectionStoreKey] === "object" ? { ...out[collectionStoreKey] } : {};
  for (const c of spec.collections ?? []) if (!Array.isArray(store[c.id])) store[c.id] = [];
  out[collectionStoreKey] = store;
  if (!out[runtimeMetaKey] || typeof out[runtimeMetaKey] !== "object") out[runtimeMetaKey] = { undo: [], notices: [], dismissed: [] };
  return out;
}

export const ActionBaseSchema = z.object({
  blockId: key.optional(), collectionId: key.optional(), recordId: z.string().min(1).max(100).optional(),
  action: z.enum(["increment", "decrement", "adjust", "reset", "start", "pause", "toggle", "submit", "recordCreate", "recordUpdate", "recordAdjust", "recordDelete", "undo", "dismissNotice", "query", "tick"]),
  actionId:z.string().min(1).max(100).optional(),
  delta:finite.optional(),
  adjustments:z.record(key,finite).refine(v=>Object.keys(v).length>0&&Object.keys(v).length<=12,"Use one to twelve numeric adjustments").optional(),
  match:z.record(key,z.union([z.string().max(500),finite,z.boolean()])).refine(v=>Object.keys(v).length>0&&Object.keys(v).length<=12,"Use one to twelve identifying fields").optional(),
  query:QueryStateSchema.optional(),
  index: z.number().int().min(0).max(5).optional(),
  noticeId: z.string().max(240).optional(),
  values: z.record(z.string(), z.union([z.string().max(500), finite, z.boolean(), z.array(z.string().max(100)).max(50)])).optional(),
}).strict();
export const ActionSchema = ActionBaseSchema.superRefine((action, ctx) => {
  const collectionAction = ["recordCreate", "recordUpdate", "recordAdjust", "recordDelete"].includes(action.action);
  if (collectionAction !== Boolean(action.collectionId)) ctx.addIssue({ code: "custom", message: "Collection actions require collectionId only" });
  if (["recordUpdate", "recordAdjust", "recordDelete"].includes(action.action) !== Boolean(action.recordId))
    ctx.addIssue({ code: "custom", message: "Record update/delete require recordId" });
  if (action.action === "undo" && (action.blockId || action.collectionId)) ctx.addIssue({ code: "custom", message: "Undo is app-wide" });
  if ((action.action === "adjust") !== (action.delta !== undefined)) ctx.addIssue({ code: "custom", message: "Counter adjustments require one finite delta" });
  if (action.action === "adjust" && action.collectionId) ctx.addIssue({ code: "custom", message: "Counter adjustments do not use collectionId" });
  if((action.action==="recordAdjust")!==Boolean(action.adjustments))
    ctx.addIssue({code:"custom",message:"Only recordAdjust accepts numeric adjustments"});
  if(action.action==="recordAdjust"&&action.values)
    ctx.addIssue({code:"custom",message:"Record adjustments cannot also replace values"});
  if(action.action==="recordAdjust"&&!action.match)
    ctx.addIssue({code:"custom",message:"Record adjustments require identifying field values"});
  if(action.match&&!["recordUpdate","recordAdjust","recordDelete"].includes(action.action))
    ctx.addIssue({code:"custom",message:"Identifying fields only apply to existing-record mutations"});
  if (action.action === "dismissNotice" && !action.noticeId) ctx.addIssue({ code: "custom", message: "Dismiss requires noticeId" });
  if (!collectionAction && !["undo", "dismissNotice","tick"].includes(action.action) && !action.blockId)
    ctx.addIssue({ code: "custom", message: "Block action requires blockId" });
  if (collectionAction && action.blockId) ctx.addIssue({ code: "custom", message: "Collection actions do not use blockId" });
});
export type RuntimeAction = z.infer<typeof ActionSchema>;

export function valueAt(records: Records, id: string): unknown {
  if (Object.hasOwn(records, id)) return records[id];
  for (const val of Object.values(records)) {
    if (val && typeof val === "object" && !Array.isArray(val) && Object.hasOwn(val, id)) return val[id];
  }
  return undefined;
}
export function isVisible(block: Pick<Block, "visibleWhen">, records: Records): boolean {
  const c = block.visibleWhen;
  if (!c) return true;
  const value = valueAt(records, c.key);
  return compare(value, c.operator, c.value);
}
function compare(actual: unknown, operator: string, expected: unknown): boolean {
  if (operator === "eq") return actual === expected;
  const a = Number(actual), b = Number(expected);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return operator === "gt" || operator === "gte" ? (operator === "gt" ? a > b : a >= b) : (operator === "lt" ? a < b : a <= b);
}
function rowsFor(records: Records, collectionId: string): Records[] {
  return records[collectionStoreKey]?.[collectionId] ?? [];
}
function matches(row: Records, filter: z.infer<typeof condition>|undefined, fields:Collection["fields"], now:number, spec?:AppSpec) {
  return !filter || matchesCondition(row,filter,fields,now,spec?.timeZone??"UTC");
}
export function queryCollection(spec:AppSpec,records:Records,block:Block,now=Date.now(),override?:QueryState){
  const collection=spec.collections?.find(item=>item.id===block.collectionId);
  if(!collection)throw new Error("Unknown query collection");
  const saved=QueryStateSchema.parse(override??records.__manifestQueries?.[block.id]??{});
  const filters=[...(saved.replaceFilters?[]:collectionBlockFilters(spec,block)),...(saved.filters??[])];
  const options={...saved,filters,sort:saved.sort??block.sort,pageSize:saved.pageSize??block.pageSize??10,searchFields:block.searchFields};
  return selectRows(rowsFor(records,collection.id),collection.fields,options,now,spec.timeZone??"UTC",(field,value)=>{
    const target=spec.collections?.find(item=>item.id===field.targetCollection);
    const label=target?.fields.find(item=>item.type==="text");
    const ids=Array.isArray(value)?value:[value];
    return ids.map(id=>String(rowsFor(records,target?.id??"").find(row=>row.id===id)?.[label?.key??"id"]??id??"")).join(" ");
  });
}
/** One declared meaning shared by list views, aggregates and runtime answers. */
export function collectionBlockFilters(spec:AppSpec|undefined,block:Block){
  const predicate=spec?.collections?.find(c=>c.id===block.collectionId)?.predicates?.find(p=>p.id===block.predicateId);
  return [...(predicate?[predicate.condition]:[]),...(block.filters??[]),...(block.filter?[block.filter]:[])];
}
function timerElapsed(block: Block, data: Records, now: number) {
  const duration = block.duration ?? 0;
  const remaining = Math.max(0, (data?.remaining ?? duration) - (typeof data?.startedAt === "number" ? (now - data.startedAt) / 1000 : 0));
  return Math.max(0, duration - remaining);
}
export function getBlockValue(block: Block, records: Records, now = Date.now(), spec?: AppSpec): any {
  const data = records[block.id];
  switch (block.type) {
    case "counter": return typeof data === "number" ? data : block.initial ?? 0;
    case "timer": {
      const remaining = data?.remaining ?? block.duration ?? 60;
      return Math.max(0, remaining - (typeof data?.startedAt === "number" ? (now - data.startedAt) / 1000 : 0));
    }
    case "checklist": return Array.isArray(data) ? data : (block.items ?? []).map(() => false);
    case "form": return data && typeof data === "object" ? data : {};
    case "collectionList": return spec?queryCollection(spec,records,block,now).rows:rowsFor(records, block.collectionId!);
    case "recordForm": return rowsFor(records, block.collectionId!);
    case "aggregate": {
      const allRows = rowsFor(records, block.collectionId!);
      const fields=spec?.collections?.find(item=>item.id===block.collectionId)?.fields??[];
      const selected = allRows.filter(row => collectionBlockFilters(spec,block).every(filter=>matches(row,filter,fields,now,spec)));
      const calculate = (picked: Records[], denominator = picked.length) => {
        if (block.aggregate === "count") return picked.length;
        if (block.aggregate === "percent") return denominator ? Math.round(picked.length / denominator * 1000) / 10 : 0;
        const values = picked.map(row => Number(row[block.aggregateField!])).filter(Number.isFinite);
        if (!values.length) return 0;
        if (block.aggregate === "sum") return values.reduce((a, b) => a + b, 0);
        if (block.aggregate === "average") return values.reduce((a, b) => a + b, 0) / values.length;
        if (block.aggregate === "min") return Math.min(...values);
        if (block.aggregate === "max") return Math.max(...values);
        return values.length;
      };
      if (!block.groupBy) return calculate(selected, allRows.length);
      const groups = new Map<string, Records[]>();
      for (const row of allRows) {
        const group = String(row[block.groupBy] ?? "");
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group)!.push(row);
      }
      const groupField = spec?.collections?.find(c => c.id === block.collectionId)?.fields.find(f => f.key === block.groupBy);
      const target = groupField?.type === "relation" ? spec?.collections?.find(c => c.id === groupField.targetCollection) : undefined;
      const targetLabelField = target?.fields.find(f => f.type === "text");
      return [...groups.entries()].map(([group, groupRows]) => {
        const picked = groupRows.filter(row => [...(block.filters??[]),...(block.filter?[block.filter]:[])].every(filter=>matches(row,filter,fields,now,spec)));
        const related = target && targetLabelField ? rowsFor(records, target.id).find(row => row.id === group) : undefined;
        return { key: group, label: related?.[targetLabelField?.key ?? ""] ?? group, value: calculate(picked, groupRows.length), total: groupRows.length };
      });
    }
    case "calculation": {
      const nums = (block.operands ?? []).map(k => {
        const value = valueAt(records, k);
        return value === undefined || value === "" ? 0 : Number(value);
      });
      if (!nums.every(Number.isFinite)) return "Invalid input";
      let value = 0;
      if (block.operation === "rate_per_minute") {
        const timer = spec?.screens.flatMap(s => s.blocks).find(b => b.id === block.durationSource && b.type === "timer");
        const elapsedMinutes = timer ? timerElapsed(timer, records[timer.id], now) / 60 : 0;
        value = elapsedMinutes > 0 ? (nums[0] ?? 0) / elapsedMinutes : 0;
      }
      if (block.operation === "sum" || block.operation === "average") value = nums.reduce((a, b) => a + b, 0) / (block.operation === "average" ? nums.length : 1);
      if (block.operation === "difference") value = nums.slice(1).reduce((a, b) => a - b, nums[0] ?? 0);
      if (block.operation === "product") value = nums.reduce((a, b) => a * b, 1);
      if (block.operation === "quotient") {
        if (nums.slice(1).some(n => n === 0)) return "Cannot divide by zero";
        value = nums.slice(1).reduce((a, b) => a / b, nums[0] ?? 0);
      }
      return Number.isFinite(value) ? Math.round(value * 1000) / 1000 : "Out of range";
    }
    default: return block.text ?? "";
  }
}
function pushUndo(records: Records, inverse: Records, previousMeta: Records) {
  const meta = records[runtimeMetaKey] ?? { undo: [], notices: [], dismissed: [] };
  const stack = Array.isArray(meta.undo) ? meta.undo : [];
  stack.push({ inverse, notices: structuredClone(previousMeta.notices ?? []), dismissed: structuredClone(previousMeta.dismissed ?? []) });
  records[runtimeMetaKey] = { ...meta, undo: stack.slice(-maxUndo) };
}
function triggerRecordRules(spec: AppSpec, records: Records, event: string, collectionId: string, row: Records, now: number) {
  const meta = records[runtimeMetaKey];
  const notices = [...(meta.notices ?? [])];
  for (const rule of spec.rules ?? []) {
    if (rule.effect!=="warning" || rule.event !== event || rule.collectionId !== collectionId || (rule.when && !matches(row, rule.when, spec.collections?.find(item=>item.id===collectionId)?.fields??[],now,spec))) continue;
    const id = `${rule.id}:${row.id}:${now}:${crypto.randomUUID()}`;
    notices.push({ id, ruleId: rule.id, message: rule.message, effect: "warning" });
  }
  records[runtimeMetaKey] = { ...meta, notices: notices.slice(-20) };
}
function applyActionInternal(spec: AppSpec, records: Records, input: RuntimeAction, now = Date.now()): Records {
  const action = ActionSchema.parse(input);
  const out = initializeRecords(spec, structuredClone(records));
  const metaBefore = structuredClone(out[runtimeMetaKey]);
  if (action.action === "undo") {
    const meta = out[runtimeMetaKey];
    const stack = [...(meta.undo ?? [])];
    const previous = stack.pop();
    if (!previous) throw new Error("There is no action to undo");
    const inv = previous.inverse as Records;
    if(inv.kind==="snapshot"){
      for(const key of Object.keys(out))if(key!==runtimeMetaKey)delete out[key];
      Object.assign(out,structuredClone(inv.data));
    } else if (inv.kind === "block") {
      if (inv.existed) out[inv.blockId] = inv.value; else delete out[inv.blockId];
    } else if (inv.kind === "recordCreate") {
      out[collectionStoreKey][inv.collectionId] = rowsFor(out, inv.collectionId).filter(row => row.id !== inv.recordId);
    } else if (inv.kind === "recordUpdate") {
      out[collectionStoreKey][inv.collectionId] = rowsFor(out, inv.collectionId).map(row => row.id === inv.recordId ? inv.before : row);
    } else if (inv.kind === "recordDelete") {
      const rows = [...rowsFor(out, inv.collectionId)];
      rows.splice(inv.index, 0, inv.before);
      out[collectionStoreKey][inv.collectionId] = rows;
    }
    out[runtimeMetaKey] = { ...meta, undo: stack, notices: previous.notices ?? [], dismissed: previous.dismissed ?? [],
      ...(inv.kind==="snapshot"?{processed:inv.processed??{}}:{}) };
    return out;
  }
  if(action.action==="tick")return out;
  if(action.action==="query"){
    const block=spec.screens.flatMap(screen=>screen.blocks).find(item=>item.id===action.blockId&&item.type==="collectionList");
    if(!block)throw new Error("Query controls require a collection list");
    const query=QueryStateSchema.parse(action.query??{});
    const fields=spec.collections?.find(item=>item.id===block.collectionId)?.fields??[];
    for(const filter of query.filters??[]) {
      const errors=conditionErrors(filter,fields);if(errors.length)throw new Error(errors.join("; "));
    }
    if(query.text&&!block.searchable)throw new Error("Search is not enabled for this list");
    if(query.sort&&!fields.some(field=>field.key===query.sort!.field))throw new Error("Unknown sort field");
    out.__manifestQueries={...out.__manifestQueries,[block.id]:query};
    return out;
  }
  if (action.action === "dismissNotice") {
    const meta = out[runtimeMetaKey];
    out[runtimeMetaKey] = {
      ...meta, notices: (meta.notices ?? []).filter((n: Records) => n.id !== action.noticeId),
      dismissed: [...(meta.dismissed ?? []), action.noticeId],
    };
    return out;
  }
  if (action.action.startsWith("record")) {
    const collection = spec.collections?.find(c => c.id === action.collectionId);
    if (!collection) throw new Error("Unknown collection");
    const current = rowsFor(out, collection.id);
    if(action.action==="recordAdjust") {
      const before=current.find(row=>row.id===action.recordId);
      if(!before)throw new Error("Record no longer exists");
      const values:Records={};
      for(const [field,delta] of Object.entries(action.adjustments!)){
        if(collection.fields.find(f=>f.key===field)?.type!=="number"||typeof before[field]!=="number")
          throw new Error("Adjustments require an existing declared numeric field");
        values[field]=finite.parse(before[field]+delta);
      }
      return applyActionInternal(spec,out,{action:"recordUpdate",collectionId:collection.id,recordId:before.id,values},now);
    }
    if (action.action === "recordCreate" || action.action === "recordUpdate") {
      if (!action.values || Object.keys(action.values).some(k => !collection.fields.some(f => f.key === k)))
        throw new Error("Record values do not match the collection fields");
      const normalized: Records = {};
      for (const field of collection.fields) {
        const value = action.values[field.key];
        if (value === undefined) {
          if (action.action === "recordUpdate") continue;
          if (["text","date","datetime"].includes(field.type)) normalized[field.key] = "";
          else if(field.type==="enum")normalized[field.key]=field.options![0]!.value;
          else if (field.type === "number") normalized[field.key] = 0;
          else if (field.type === "boolean") normalized[field.key] = false;
          else normalized[field.key] = field.multiple ? [] : "";
          continue;
        }
        if (field.type === "number") normalized[field.key] = finite.parse(typeof value === "string" && value.trim() !== "" ? Number(value) : value);
        else if (field.type === "boolean") normalized[field.key] = z.boolean().parse(value);
        else if (field.type === "date") normalized[field.key] = value === "" ? "" : DateValueSchema.parse(value);
        else if(field.type==="datetime")normalized[field.key]=value===""?"":new Date(DateTimeValueSchema.parse(value)).toISOString();
        else if(field.type==="enum"){
          if(!field.options?.some(option=>option.value===value))throw new Error(`Choose a valid ${field.label}`);
          normalized[field.key]=value;
        }
        else if (field.type === "relation") {
          const ids = field.multiple ? z.array(z.string().max(100)).max(50).parse(value).filter(Boolean) : [z.string().max(100).parse(value)].filter(Boolean);
          const targets = rowsFor(out, field.targetCollection!);
          if (ids.some(id => !targets.some(row => row.id === id))) throw new Error(`Unknown related record in ${field.label}`);
          normalized[field.key] = field.multiple ? ids : ids[0] ?? "";
        } else normalized[field.key] = z.string().max(500).parse(value);
      }
      if (action.action === "recordCreate") {
        if (current.length >= maxRows) throw new Error(`A collection can hold at most ${maxRows} records`);
        const row = { id: crypto.randomUUID(), ...normalized, __revision:1 };
        out[collectionStoreKey][collection.id] = [...current, row];
        pushUndo(out, { kind: "recordCreate", collectionId: collection.id, recordId: row.id }, metaBefore);
        triggerRecordRules(spec, out, "record.created", collection.id, row, now);
      } else {
        const before = current.find(row => row.id === action.recordId);
        if (!before) throw new Error("Record not found");
        const after = { ...before, ...normalized, __revision:(before.__revision??0)+1 };
        out[collectionStoreKey][collection.id] = current.map(row => row.id === before.id ? after : row);
        pushUndo(out, { kind: "recordUpdate", collectionId: collection.id, recordId: before.id, before }, metaBefore);
        triggerRecordRules(spec, out, "record.updated", collection.id, after, now);
      }
      return out;
    }
    const index = current.findIndex(row => row.id === action.recordId);
    if (index < 0) throw new Error("Record not found");
    const before = current[index]!;
    for (const other of spec.collections ?? []) for (const field of other.fields) {
      if (field.type !== "relation" || field.targetCollection !== collection.id) continue;
      if (rowsFor(out, other.id).some(row => field.multiple ? (row[field.key] ?? []).includes(before.id) : row[field.key] === before.id))
        throw new Error(`Record is still referenced by ${other.label}`);
    }
    out[collectionStoreKey][collection.id] = current.filter(row => row.id !== before.id);
    pushUndo(out, { kind: "recordDelete", collectionId: collection.id, recordId: before.id, before, index }, metaBefore);
    triggerRecordRules(spec, out, "record.deleted", collection.id, before, now);
    return out;
  }

  const block = spec.screens.flatMap(s => s.blocks).find(b => b.id === action.blockId);
  if (!block) throw new Error("Unknown block");
  if (!isVisible(block, out)) throw new Error("This control is not currently available");
  const { action: op } = action;
  if (block.type === "counter" && ["increment", "decrement", "adjust", "reset"].includes(op)) {
    const value = op === "reset" ? block.initial ?? 0
      : op === "adjust" ? getBlockValue(block, out, now, spec) + finite.parse(action.delta)
      : getBlockValue(block, out, now, spec) + (block.step ?? 1) * (op === "decrement" ? -1 : 1);
    pushUndo(out, { kind: "block", blockId: block.id, existed: Object.hasOwn(out, block.id), value: out[block.id] }, metaBefore);
    out[block.id] = finite.parse(value);
  } else if (block.type === "timer" && ["start", "pause", "reset"].includes(op)) {
    pushUndo(out, { kind: "block", blockId: block.id, existed: Object.hasOwn(out, block.id), value: out[block.id] }, metaBefore);
    out[block.id] = { remaining: op === "reset" ? block.duration : getBlockValue(block, out, now, spec), startedAt: op === "start" ? now : null,
      hasStarted: op === "reset" ? false : op === "start" ? true : (out[block.id]?.hasStarted ?? (out[block.id]?.startedAt != null || getBlockValue(block, out, now, spec) < block.duration!)),
      runId:op==="reset"?crypto.randomUUID():out[block.id]?.runId??out[block.id]?.startedAt??crypto.randomUUID() };
  } else if (block.type === "checklist" && op === "toggle") {
    const index = action.index;
    if (index === undefined || index >= (block.items?.length ?? 0)) throw new Error("Invalid checklist item");
    const items = [...getBlockValue(block, out, now, spec)];
    pushUndo(out, { kind: "block", blockId: block.id, existed: Object.hasOwn(out, block.id), value: out[block.id] }, metaBefore);
    items[index] = !items[index];
    out[block.id] = items;
  } else if (block.type === "form" && op === "submit") {
    const values: Records = {};
    for (const f of block.fields ?? []) {
      const raw = action.values?.[f.key];
      values[f.key] = f.type === "number" ? finite.parse(raw === "" || raw === undefined ? NaN : Number(raw)) : z.string().max(500).parse(raw ?? "");
    }
    pushUndo(out, { kind: "block", blockId: block.id, existed: Object.hasOwn(out, block.id), value: out[block.id] }, metaBefore);
    out[block.id] = values;
  } else throw new Error(`Action ${op} not allowed for ${block.type}`);
  return out;
}

function timerEffectKey(rule:z.infer<typeof RuleSchema>,records:Records){
  return `timer:${rule.id}:${rule.blockId}`;
}
export function hasPendingTimerEffects(spec:AppSpec,records:Records,now=Date.now()){
  return (spec.rules??[]).some(rule=>{
    if(rule.event!=="timer.completed"||rule.effect!=="createRecord")return false;
    const timer=spec.screens.flatMap(screen=>screen.blocks).find(block=>block.id===rule.blockId);
    return timer&&typeof records[timer.id]?.startedAt==="number"&&getBlockValue(timer,records,now,spec)<=0&&records[runtimeMetaKey]?.processed?.[timerEffectKey(rule,records)]!==(records[timer.id].runId??records[timer.id].startedAt);
  });
}
export function applyAction(spec:AppSpec,records:Records,input:RuntimeAction,now=Date.now()):Records{
  const action=ActionSchema.parse(input);
  if(action.actionId&&records[runtimeMetaKey]?.receipts?.includes(action.actionId))return structuredClone(records);
  let out=applyActionInternal(spec,records,action,now);
  if(!["undo","query","tick","dismissNotice"].includes(action.action))delete out.__manifestCommandContext;
  const initialMeta=initializeRecords(spec,records)[runtimeMetaKey];
  const processed={...(out[runtimeMetaKey]?.processed??{})};
  let effects=0;
  for(const rule of spec.rules??[]){
    if(rule.effect!=="createRecord")continue;
    let row:Records|undefined,eventKey:string|undefined,eventToken:string|number="once";
    if(action.action==="tick"&&rule.event==="timer.completed"){
      const timer=spec.screens.flatMap(screen=>screen.blocks).find(block=>block.id===rule.blockId);
      if(timer&&typeof out[timer.id]?.startedAt==="number"&&getBlockValue(timer,out,now,spec)<=0){eventKey=timerEffectKey(rule,out);eventToken=out[timer.id].runId??out[timer.id].startedAt;}
    } else if(rule.collectionId===action.collectionId&&
      ((action.action==="recordCreate"&&rule.event==="record.created")||(["recordUpdate","recordAdjust"].includes(action.action)&&rule.event==="record.updated"))){
      row=action.action==="recordCreate"?rowsFor(out,action.collectionId!).at(-1):rowsFor(out,action.collectionId!).find(item=>item.id===action.recordId);
      if(row&&(!rule.when||matches(row,rule.when,spec.collections?.find(item=>item.id===rule.collectionId)?.fields??[],now,spec)))
        {eventKey=`record:${rule.id}:${row.id}`;eventToken=rule.oncePerRecord===false?row.__revision??0:"once";}
    }
    if(!eventKey||processed[eventKey]===eventToken)continue;
    const values:Records={};
    for(const [key,mapping] of Object.entries(rule.values??{})){
      if(mapping.source==="literal")values[key]=mapping.value;
      else if(mapping.source==="event")values[key]=row?.[mapping.field!];
      else if(mapping.source==="today")values[key]=localDate(now,spec.timeZone??"UTC");
      else if(mapping.source==="now")values[key]=new Date(now).toISOString();
      else if(mapping.source==="block"){
        const block=spec.screens.flatMap(screen=>screen.blocks).find(item=>item.id===mapping.blockId)!;
        values[key]=getBlockValue(block,out,now,spec);
      }
    }
    // Derived writes use the same validator, but never cascade into more creation rules.
    // A failure throws before anything can be persisted by the caller.
    out=applyActionInternal(spec,out,{action:"recordCreate",collectionId:rule.targetCollection,values},now);
    processed[eventKey]=eventToken;
    effects++;
  }
  if(effects){
    out[runtimeMetaKey]={...out[runtimeMetaKey],processed,
      undo:[...(initialMeta.undo??[]),{
        inverse:{kind:"snapshot",data:Object.fromEntries(Object.entries(initializeRecords(spec,structuredClone(records))).filter(([key])=>key!==runtimeMetaKey)),
          processed:action.action==="tick"?processed:initialMeta.processed??{}},
        notices:structuredClone(initialMeta.notices??[]),dismissed:structuredClone(initialMeta.dismissed??[]),
      }].slice(-maxUndo),
    };
  }
  if(action.actionId)out[runtimeMetaKey]={...out[runtimeMetaKey],receipts:[...(out[runtimeMetaKey]?.receipts??[]),action.actionId].slice(-512)};
  return out;
}

export function activeWarnings(spec: AppSpec, records: Records, now = Date.now()): Array<{ id: string; message: string }> {
  const meta = records[runtimeMetaKey] ?? {};
  const notices = (meta.notices ?? []).filter((n: Records) => !(meta.dismissed ?? []).includes(n.id));
  for (const rule of spec.rules ?? []) {
    if (rule.event !== "timer.completed"||rule.effect!=="warning") continue;
    const block = spec.screens.flatMap(s => s.blocks).find(b => b.id === rule.blockId && b.type === "timer");
    if (!block || getBlockValue(block, records, now, spec) > 0 || typeof records[block.id]?.startedAt !== "number") continue;
    const id = `timer:${rule.id}:${block.id}:${records[block.id]?.runId??records[block.id]?.startedAt}`;
    if (!(meta.dismissed ?? []).includes(id) && !notices.some((n: Records) => n.id === id)) notices.push({ id, ruleId: rule.id, message: rule.message!, effect: "warning" });
  }
  return notices.slice(-20).map((n: Records) => ({ id: n.id, message: n.message }));
}
export function canUndo(records: Records): boolean {
  return Array.isArray(records[runtimeMetaKey]?.undo) && records[runtimeMetaKey].undo.length > 0;
}

function wrap(text: string, width = 44): string[] {
  return text.split("\n").flatMap(line => {
    const chunks: string[] = [];
    let rest = line;
    while (rest.length > width) { chunks.push(rest.slice(0, width)); rest = rest.slice(width); }
    chunks.push(rest);
    return chunks;
  });
}
export function renderScreen(spec: AppSpec, records: Records, screenId = spec.screens[0]?.id, now = Date.now()): string {
  const screen = spec.screens.find(s => s.id === screenId) ?? spec.screens[0];
  if (!screen) return "";
  const lines = [screen.title.toUpperCase(), ""];
  const warnings = activeWarnings(spec, records, now);
  if (warnings.length) lines.push(`! ${warnings.at(-1)!.message.slice(0, 42)}`);
  for (const b of screen.blocks.filter(b => isVisible(b, records))) {
    const value = getBlockValue(b, records, now, spec);
    if (b.type === "text") lines.push(...wrap(b.text ?? b.label));
    else if (b.type === "timer") lines.push(`${b.label}: ${Math.floor(value / 60).toString().padStart(2, "0")}:${Math.floor(value % 60).toString().padStart(2, "0")}`);
    else if (b.type === "checklist") lines.push(...(b.items ?? []).map((item, i) => `${value[i] ? "[x]" : "[ ]"} ${item}`));
    else if (b.type === "form") lines.push(...(b.fields ?? []).map(f => `${f.label}: ${String(value[f.key] ?? "--").slice(0, Math.max(1, 44 - f.label.length - 2))}`));
    else if (b.type === "navigation") lines.push(`> ${b.label}`);
    else if (b.type === "collectionList") {
      const collection = spec.collections?.find(c => c.id === b.collectionId);
      const fields = b.displayFields?.length ? b.displayFields : collection?.fields.slice(0, 2).map(f => f.key) ?? [];
      const rows = (value as Records[]).slice(0,3);
      lines.push(`${b.label}: ${rows.length} shown`);
      for (const row of rows) lines.push(fields.map(k => String(row[k] ?? "--")).join(" ").slice(0, 44));
    } else if (b.type === "recordForm") lines.push(`${b.label}: add or edit on phone`);
    else if (b.type === "aggregate") {
      if (Array.isArray(value)) {
        lines.push(`${b.label}:`);
        for (const group of value.slice(0, 3)) lines.push(`${String(group.label).slice(0, 24)}: ${blockDisplay(b, group.value)}`);
      } else lines.push(`${b.label}: ${blockDisplay(b, value)}`);
    }
    else lines.push(`${b.label}: ${value}`);
  }
  return lines.join("\n");
}
function blockDisplay(block: Block, value: unknown) {
  if (block.aggregate === "percent") return `${Number(value).toFixed(1)}%`;
  if (block.type === "calculation" && block.operation === "rate_per_minute") return `${Number(value).toFixed(2)}/min`;
  return String(value);
}
export function validateDefinition(input: unknown): { valid: boolean; errors: string[] } {
  const parsed = AppSpecSchema.safeParse(input);
  if (!parsed.success) return { valid: false, errors: parsed.error.issues.map(i => `${i.path.join(".")}: ${i.message}`) };
  const errors: string[] = [];
  for (const screen of parsed.data.screens) {
    const lines = renderScreen(parsed.data, initializeRecords(parsed.data), screen.id).split("\n");
    const budget = (parsed.data.rules?.length ?? 0) ? 1 : 0;
    if (lines.length > 10) errors.push(`Screen ${screen.id}: ${lines.length} lines exceeds 10 HUD lines. Split into screens.`);
    if (lines.some(l => l.length > 48)) errors.push(`Screen ${screen.id}: line exceeds 48 characters.`);
    if (budget && lines.length === 10) errors.push(`Screen ${screen.id}: warning line may exceed the 10-line HUD limit.`);
  }
  return { valid: errors.length === 0, errors };
}
