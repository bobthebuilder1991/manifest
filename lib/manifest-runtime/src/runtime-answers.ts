import {collectionBlockFilters,queryCollection,type AppSpec,type Block,type Records,type QueryCondition} from "./index.ts";

/** Factual language from execution only. No model-authored answer or stale UI count. */
export function collectionAnswer(spec:AppSpec,records:Records,block:Block,now=Date.now()){
  const collection=spec.collections!.find(c=>c.id===block.collectionId)!;
  const saved=records.__manifestQueries?.[block.id]??{};
  const filters:QueryCondition[]=[...(saved.replaceFilters?[]:collectionBlockFilters(spec,block)),...(saved.filters??[])];
  const fields=collection.fields;
  const label=(key:string)=>fields.find(f=>f.key===key)?.label??key;
  const text=(value:unknown)=>String(value??"").replace(/[\r\n]+/g," ").slice(0,100);
  const operators:Record<string,string>={
    eq:"equal to",ne:"not equal to",gt:"greater than",gte:"at least",lt:"less than",lte:"at or below",
    contains:"containing",before:"before",after:"after",on_or_before:"on or before",on_or_after:"on or after",
  };
  const conditions=filters.map(f=>["overdue","today","upcoming"].includes(f.operator)
    ?`${label(f.field)} ${f.operator}${f.operator==="upcoming"?` within ${f.days??7} days`:""} (${spec.timeZone??"UTC"})`
    :`${label(f.field)} ${operators[f.operator]??f.operator} ${f.valueField?`each record's ${label(f.valueField)}`:text(
      fields.find(field=>field.key===f.field)?.options?.find(o=>o.value===f.value)?.label??f.value)}`);
  if(saved.text?.trim())conditions.push(`search “${text(saved.text.trim())}”`);
  const criteria=conditions.length?conditions.join(" and "):"the current view";
  const view=queryCollection(spec,records,block,now);
  if(!view.total)return `No ${collection.label} match ${criteria}.`;
  const nameField=fields.find(f=>f.type==="text")?.key;
  const details=[...new Set(filters.flatMap(f=>[f.field,...(f.valueField?[f.valueField]:[])]))]
    .filter(key=>key!==nameField).slice(0,4);
  const detailKeys=details.length?details:fields.filter(f=>f.key!==nameField&&["number","enum","date","datetime"].includes(f.type)).slice(0,3).map(f=>f.key);
  const format=(key:string,value:unknown)=>{
    const field=fields.find(f=>f.key===key);
    return text(field?.type==="enum"?field.options?.find(o=>o.value===value)?.label??value:value);
  };
  const rows=view.rows.slice(0,5).map(row=>{
    const title=nameField?text(row[nameField]):"Record";
    const values=detailKeys.map(key=>`${label(key)}: ${format(key,row[key])}`).join("; ");
    return `${title}${values?` (${values})`:""}`;
  });
  return `Found ${view.total} matching ${view.total===1?"record":"records"} in ${collection.label} (${criteria}): ${rows.join("; ")}.${
    view.total>rows.length?` Showing ${rows.length} of ${view.total} matches, page ${view.page} of ${view.pageCount}.`:""}`.slice(0,1500);
}
