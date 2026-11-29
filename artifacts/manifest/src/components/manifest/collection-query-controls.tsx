import { useEffect,useState } from "react";
import type { AppSpec, Block, RuntimeInput } from "@workspace/api-client-react";
import { queryCollection, type QueryState, type QueryCondition } from "@workspace/manifest-runtime";
import { rs, type Records } from "@/lib/runtime";
import { Button } from "@/components/ui/button";

type Props={spec:AppSpec;block:Block;records:Records;now:number;pending:boolean;onAction:(input:RuntimeInput)=>void};
const control="min-h-10 min-w-0 rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground";
export function CollectionQueryControls({spec,block,records,now,pending,onAction}:Props){
  const collection=spec.collections?.find(item=>item.id===block.collectionId);
  const saved=((records.__manifestQueries as Record<string,QueryState>|undefined)?.[block.id]??{});
  const result=queryCollection(rs(spec),records,block as never,now);
  const [text,setText]=useState(saved.text??"");
  const [filters,setFilters]=useState<QueryCondition[]>(saved.filters??[]);
  const [sort,setSort]=useState(saved.sort??block.sort);
  const [pageSize,setPageSize]=useState(saved.pageSize??block.pageSize??10);
  const [replaceFilters,setReplaceFilters]=useState(saved.replaceFilters??false);
  const savedFingerprint=JSON.stringify(saved);
  useEffect(()=>{
    setText(saved.text??"");setFilters(saved.filters??[]);
    setSort(saved.sort??block.sort);setPageSize(saved.pageSize??block.pageSize??10);
    setReplaceFilters(saved.replaceFilters??false);
  },[savedFingerprint,block.id]);
  if(!collection)return null;
  const fields=collection.fields.filter(field=>!block.filterFields?.length||block.filterFields.includes(field.key));
  const send=(query:QueryState)=>onAction({action:"query",blockId:block.id,query:query as RuntimeInput["query"]});
  return <form className="mb-3 space-y-2 rounded-lg bg-muted/40 p-3" aria-label={`${block.label} search and filters`} onSubmit={event=>{
    event.preventDefault();send({text,filters,sort,pageSize,page:1,replaceFilters});
  }}>
    <p className="text-xs text-muted-foreground">Dates use {spec.timeZone??"UTC"}. {replaceFilters?"Temporary query replaces saved view filters; the app definition is unchanged.":"Filters combine with the saved view filters."}</p>
    <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={replaceFilters}
      onChange={event=>setReplaceFilters(event.target.checked)}/>Use temporary filters instead of saved view filters</label>
    {block.searchable&&<label className="block text-xs">Search records
      <input className={`${control} mt-1 w-full`} type="search" value={text} onChange={event=>setText(event.target.value)} placeholder="Search saved records" data-testid={`search-${block.id}`}/>
    </label>}
    {filters.map((filter,index)=>{
      const field=fields.find(item=>item.key===filter.field);
      const date=field?.type==="date"||field?.type==="datetime";
      const operators=date?["overdue","upcoming","today","before","after","on_or_before","on_or_after"]:field?.type==="number"?["eq","ne","gt","gte","lt","lte"]:field?.type==="enum"||field?.type==="boolean"||field?.type==="relation"?["eq","ne"]:["contains","eq","ne"];
      const update=(patch:Partial<QueryCondition>)=>setFilters(previous=>previous.map((item,i)=>i===index?{...item,...patch}:item));
      const needsValue=!["overdue","upcoming","today"].includes(filter.operator);
      return <div key={index} className="flex flex-wrap gap-2">
        <select aria-label="Filter field" className={control} value={filter.field} onChange={event=>{
          const next=fields.find(item=>item.key===event.target.value)!;
          update({field:next.key,operator:["date","datetime"].includes(next.type)?"overdue":next.type==="text"?"contains":"eq",
            valueField:undefined,value:next.type==="enum"?next.options?.[0]?.value:next.type==="boolean"?false:next.type==="number"?0:""});
        }}>{fields.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}</select>
        <select aria-label="Filter comparison" className={control} value={filter.operator} onChange={event=>update({operator:event.target.value as QueryCondition["operator"]})}>{operators.map(operator=><option key={operator} value={operator}>{operator.replaceAll("_"," ")}</option>)}</select>
        {filter.operator==="upcoming"&&<input aria-label="Upcoming days" className={control} type="number" min="0" max="3650" value={filter.days??7} onChange={event=>update({days:Number(event.target.value)})}/>}
        {needsValue&&(filter.valueField?<select aria-label="Compare with field" className={control} value={filter.valueField} onChange={event=>update({valueField:event.target.value})}>{collection.fields.filter(f=>f.type==="number").map(f=><option key={f.key} value={f.key}>Field: {f.label}</option>)}</select>
          :field?.type==="enum"?<select aria-label="Filter value" className={control} value={String(filter.value??"")} onChange={event=>update({value:event.target.value})}>{field.options?.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select>
          :field?.type==="relation"?<select aria-label="Filter value" className={control} value={String(filter.value??"")} onChange={event=>update({value:event.target.value})}><option value="">None</option>{(((records.__manifestCollections as Record<string,Array<Record<string,unknown>>>|undefined)?.[field.targetCollection??""])??[]).map(row=>{
            const target=spec.collections?.find(item=>item.id===field.targetCollection);
            const label=target?.fields.find(item=>item.type==="text")?.key??"id";
            return <option key={String(row.id)} value={String(row.id)}>{String(row[label]??row.id)}</option>;
          })}</select>
          :field?.type==="boolean"?<select aria-label="Filter value" className={control} value={String(filter.value??false)} onChange={event=>update({value:event.target.value==="true"})}><option value="true">Yes</option><option value="false">No</option></select>
          :<input aria-label="Filter value" className={control} type={field?.type==="number"?"number":field?.type==="date"?"date":"text"} placeholder={field?.type==="datetime"?"ISO date-time with offset":"Value"} value={String(filter.value??"")} onChange={event=>update({value:field?.type==="number"?Number(event.target.value):event.target.value})}/>)}
        <Button type="button" size="sm" variant="ghost" onClick={()=>setFilters(previous=>previous.filter((_,i)=>i!==index))}>Remove filter</Button>
      </div>;
    })}
    <div className="flex flex-wrap items-center gap-2">
      {fields.length>0&&filters.length<12&&<Button type="button" size="sm" variant="outline" onClick={()=>{
        const field=fields[0]!;
        setFilters(previous=>[...previous,{field:field.key,operator:field.type==="text"?"contains":["date","datetime"].includes(field.type)?"overdue":"eq",
          value:field.type==="enum"?field.options?.[0]?.value:field.type==="boolean"?false:field.type==="number"?0:""}]);
      }}>Add filter</Button>}
      <select aria-label="Sort field" className={control} value={sort?.field??""} onChange={event=>setSort(event.target.value?{field:event.target.value,direction:sort?.direction??"asc"}:undefined)}>
        <option value="">{block.sort?"Default order":"Insertion order"}</option>{collection.fields.map(field=><option key={field.key} value={field.key}>{field.label}</option>)}
      </select>
      {sort&&<select aria-label="Sort direction" className={control} value={sort.direction} onChange={event=>setSort({...sort,direction:event.target.value as "asc"|"desc"})}><option value="asc">Ascending</option><option value="desc">Descending</option></select>}
      <select aria-label="Records per page" className={control} value={pageSize} onChange={event=>setPageSize(Number(event.target.value))}>{[...new Set([5,10,25,50,pageSize])].sort((a,b)=>a-b).map(size=><option key={size} value={size}>{size} per page</option>)}</select>
      <Button type="submit" size="sm" disabled={pending} data-testid={`apply-query-${block.id}`}>Apply</Button>
      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={()=>{setText("");setFilters([]);setSort(block.sort);setPageSize(block.pageSize??10);setReplaceFilters(false);send({page:1});}}>Clear</Button>
    </div>
    <div className="flex items-center justify-between gap-2 text-xs" aria-live="polite">
      <span>{result.total} matching · Page {result.page} of {result.pageCount}</span>
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="outline" disabled={pending||result.page<=1} onClick={()=>send({...saved,page:result.page-1})}>Previous</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending||result.page>=result.pageCount} onClick={()=>send({...saved,page:result.page+1})}>Next</Button>
      </div>
    </div>
  </form>;
}
