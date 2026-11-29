import { z } from "zod";

export const ScalarSchema = z.union([z.string().max(500), z.number().finite(), z.boolean(), z.null()]);
export const TimeZoneSchema = z.string().max(100).refine(value => {
  try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; }
}, "Use a valid IANA timezone");
export const DateValueSchema = z.string().refine(value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Use a real calendar date (YYYY-MM-DD)");
export const DateTimeValueSchema = z.string().datetime({ offset: true });
const fieldKey = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/)
  .refine(value => !["constructor", "prototype", "__proto__"].includes(value), "Reserved identifier");
export const ConditionSchema = z.object({
  field: fieldKey,
  operator: z.enum(["eq", "ne", "gt", "gte", "lt", "lte", "contains", "before", "after", "on_or_before", "on_or_after", "overdue", "upcoming", "today"]),
  value: ScalarSchema.optional(),
  valueField: fieldKey.optional(),
  days: z.number().int().min(0).max(3650).optional(),
}).strict().superRefine((condition, ctx) => {
  if (condition.valueField && (condition.value !== undefined || !["gt","gte","lt","lte","eq","ne"].includes(condition.operator)))
    ctx.addIssue({code:"custom",message:"Field comparison needs exactly one numeric field operand"});
  if (!["overdue", "upcoming", "today"].includes(condition.operator) && condition.value === undefined && !condition.valueField)
    ctx.addIssue({ code: "custom", message: "This filter requires a value" });
});
export const SortSchema = z.object({
  field: fieldKey, direction: z.enum(["asc", "desc"]),
}).strict();
export const QueryStateSchema = z.object({
  text: z.string().max(300).optional(),
  replaceFilters: z.boolean().optional(),
  filters: z.array(ConditionSchema).max(12).optional(),
  sort: SortSchema.optional(),
  page: z.number().int().min(1).max(500).optional(),
  pageSize: z.number().int().min(1).max(50).optional(),
}).strict();
export type QueryCondition = z.infer<typeof ConditionSchema>;
export type QueryState = z.infer<typeof QueryStateSchema>;
type Field = { key: string; type: string; options?: Array<{ value: string; label: string }>; targetCollection?: string };

const dateFormatters=new Map<string,Intl.DateTimeFormat>();
export function localDate(now: number, timeZone = "UTC") {
  let formatter=dateFormatters.get(timeZone);
  if(!formatter){formatter=new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });dateFormatters.set(timeZone,formatter);}
  const parts = formatter.formatToParts(now);
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)!.value).join("-");
}
function dateOrdinal(date: string) { return Date.parse(`${date}T00:00:00Z`) / 86400000; }

export function matchesCondition(row: Record<string, any>, filter: QueryCondition, fields: Field[], now: number, timeZone = "UTC"): boolean {
  const field = fields.find(item => item.key === filter.field);
  if (!field) return false;
  const actual = row[filter.field];
  const expected = filter.valueField ? row[filter.valueField] : filter.value;
  if(filter.valueField && (typeof actual!=="number"||typeof expected!=="number"))return false;
  if (["overdue", "upcoming", "today", "before", "after", "on_or_before", "on_or_after"].includes(filter.operator)) {
    if (!actual || !["date", "datetime"].includes(field.type)) return false;
    const isDate = field.type === "date";
    if (!(isDate ? DateValueSchema : DateTimeValueSchema).safeParse(actual).success) return false;
    const today = localDate(now, timeZone);
    const date = isDate ? actual : localDate(Date.parse(actual), timeZone);
    const point = isDate ? dateOrdinal(actual) : Date.parse(actual);
    if (filter.operator === "today") return date === today;
    if (filter.operator === "overdue") return point < (isDate ? dateOrdinal(today) : now);
    if (filter.operator === "upcoming") return point >= (isDate ? dateOrdinal(today) : now) && dateOrdinal(date) <= dateOrdinal(today) + (filter.days ?? 7);
    const limit = isDate ? dateOrdinal(String(expected)) : Date.parse(String(expected));
    return filter.operator === "before" ? point < limit : filter.operator === "after" ? point > limit : filter.operator === "on_or_before" ? point <= limit : point >= limit;
  }
  const equal=field.type==="relation"&&Array.isArray(actual)?actual.includes(expected)
    :field.type==="datetime"&&actual&&expected?Date.parse(actual)===Date.parse(String(expected)):actual===expected;
  if (filter.operator === "eq") return equal;
  if (filter.operator === "ne") return !equal;
  if (filter.operator === "contains") return String(actual ?? "").toLowerCase().includes(String(expected ?? "").toLowerCase());
  const a = Number(actual), b = Number(expected);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return filter.operator === "gt" ? a > b : filter.operator === "gte" ? a >= b : filter.operator === "lt" ? a < b : a <= b;
}

export function conditionErrors(filter: QueryCondition, fields: Field[]): string[] {
  const field = fields.find(item => item.key === filter.field);
  if (!field) return [`Unknown filter field "${filter.field}"`];
  const errors: string[] = [];
  if(filter.valueField) {
    if(field.type!=="number"||fields.find(f=>f.key===filter.valueField)?.type!=="number")
      errors.push("Field comparisons require two declared numeric fields");
    return errors;
  }
  if (["overdue", "today", "upcoming", "before", "after", "on_or_before", "on_or_after"].includes(filter.operator) && !["date", "datetime"].includes(field.type))
    errors.push(`Date filter "${filter.field}" requires a date or datetime field`);
  if (["before", "after", "on_or_before", "on_or_after"].includes(filter.operator) && !(field.type === "datetime" ? DateTimeValueSchema : DateValueSchema).safeParse(filter.value).success)
    errors.push(`Invalid date comparison value for "${filter.field}"`);
  if (["gt", "gte", "lt", "lte"].includes(filter.operator) && (field.type !== "number" || typeof filter.value !== "number"))
    errors.push(`Numeric comparison "${filter.field}" requires numeric field and value`);
  if (field.type === "enum" && ["eq", "ne"].includes(filter.operator) && !field.options?.some(option => option.value === filter.value))
    errors.push(`Unknown enum choice in "${filter.field}"`);
  if (field.type === "boolean" && ["eq", "ne"].includes(filter.operator) && typeof filter.value !== "boolean")
    errors.push(`Boolean filter "${filter.field}" requires true or false`);
  if(["eq","ne"].includes(filter.operator)&&field.type==="number"&&typeof filter.value!=="number")
    errors.push(`Number filter "${filter.field}" requires a numeric value`);
  if(["eq","ne","contains"].includes(filter.operator)&&["text","relation"].includes(field.type)&&typeof filter.value!=="string")
    errors.push(`Filter "${filter.field}" requires a text or stable reference value`);
  if(filter.operator==="contains"&&field.type!=="text")errors.push(`Contains requires a text field`);
  if(["eq","ne"].includes(filter.operator)&&["date","datetime"].includes(field.type)&&filter.value!==""&&!(field.type==="date"?DateValueSchema:DateTimeValueSchema).safeParse(filter.value).success)
    errors.push(`Invalid date value for "${filter.field}"`);
  return errors;
}

export function selectRows(
  rows: Array<Record<string, any>>, fields: Field[], options: QueryState & { searchFields?: string[] },
  now: number, timeZone: string, resolveReference?: (field: Field, value: unknown) => string,
) {
  const query = (options.text ?? "").normalize("NFKC").toLowerCase().trim();
  const searchFields = options.searchFields ?? fields.map(field => field.key);
  let selected = rows.filter(row =>
    (options.filters ?? []).every(filter => matchesCondition(row, filter, fields, now, timeZone)) &&
    (!query || searchFields.some(key => {
      const field = fields.find(item => item.key === key)!;
      const value = field?.type === "enum" ? field.options?.find(option => option.value === row[key])?.label ?? row[key]
        : field?.type === "relation" && resolveReference ? resolveReference(field, row[key]) : row[key];
      return String(value ?? "").normalize("NFKC").toLowerCase().includes(query);
    })));
  const sort = options.sort;
  if (sort) selected = [...selected].sort((a, b) => {
    const field = fields.find(item => item.key === sort.field);
    const av = a[sort.field], bv = b[sort.field];
    const compare = field?.type === "number" ? Number(av ?? 0) - Number(bv ?? 0)
      :field?.type==="datetime"?(av?Date.parse(av):0)-(bv?Date.parse(bv):0)
      :field?.type==="enum"?(field.options?.findIndex(option=>option.value===av)??-1)-(field.options?.findIndex(option=>option.value===bv)??-1)
      :field?.type==="relation"&&resolveReference?resolveReference(field,av).localeCompare(resolveReference(field,bv),"en")
      :String(av ?? "").localeCompare(String(bv ?? ""), "en");
    return (sort.direction === "asc" ? compare : -compare) || String(a.id).localeCompare(String(b.id), "en");
  });
  const pageSize = options.pageSize ?? 10;
  const pageCount = Math.max(1, Math.ceil(selected.length / pageSize));
  const page = Math.min(options.page ?? 1, pageCount);
  return { rows: selected.slice((page - 1) * pageSize, page * pageSize), total: selected.length, page, pageSize, pageCount };
}
