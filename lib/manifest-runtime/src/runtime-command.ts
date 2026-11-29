import { z } from "zod";
import {collectionAnswer} from "./runtime-answers.ts";
import {CalendarStepSchema,calendarStepDetails} from "./calendar-intent.ts";
import {
  ActionSchema,ActionBaseSchema, applyAction, getBlockValue, isVisible, queryCollection, type AppSpec, type Records, type RuntimeAction,
} from "./index.ts";

// Advertise action-specific shapes, not the flat optional-field transport schema.
export const RuntimePlannerActionSchema=z.lazy(()=>z.discriminatedUnion("action",[
  z.object({action:z.literal("adjust"),blockId:ActionBaseSchema.shape.blockId.unwrap(),delta:ActionBaseSchema.shape.delta.unwrap()}).strict(),
  ...(["increment","decrement","reset","start","pause"] as const).map(action=>z.object({action:z.literal(action),blockId:ActionBaseSchema.shape.blockId.unwrap()}).strict()),
  z.object({action:z.literal("toggle"),blockId:ActionBaseSchema.shape.blockId.unwrap(),index:ActionBaseSchema.shape.index.unwrap()}).strict(),
  z.object({action:z.literal("submit"),blockId:ActionBaseSchema.shape.blockId.unwrap(),values:ActionBaseSchema.shape.values.unwrap()}).strict(),
  z.object({action:z.literal("recordCreate"),collectionId:ActionBaseSchema.shape.collectionId.unwrap(),values:ActionBaseSchema.shape.values.unwrap()}).strict(),
  z.object({action:z.literal("recordUpdate"),collectionId:ActionBaseSchema.shape.collectionId.unwrap(),recordId:ActionBaseSchema.shape.recordId.unwrap(),match:ActionBaseSchema.shape.match.unwrap(),values:ActionBaseSchema.shape.values.unwrap()}).strict(),
  z.object({action:z.literal("recordAdjust"),collectionId:ActionBaseSchema.shape.collectionId.unwrap(),recordId:ActionBaseSchema.shape.recordId.unwrap(),match:ActionBaseSchema.shape.match.unwrap(),adjustments:ActionBaseSchema.shape.adjustments.unwrap()}).strict(),
  z.object({action:z.literal("recordDelete"),collectionId:ActionBaseSchema.shape.collectionId.unwrap(),recordId:ActionBaseSchema.shape.recordId.unwrap(),match:ActionBaseSchema.shape.match.unwrap()}).strict(),
  z.object({action:z.literal("query"),blockId:ActionBaseSchema.shape.blockId.unwrap(),query:ActionBaseSchema.shape.query.unwrap()}).strict(),
  z.object({action:z.literal("undo")}).strict(),
  z.object({action:z.literal("dismissNotice"),noticeId:ActionBaseSchema.shape.noticeId.unwrap()}).strict(),
]));
export function semanticLanguageInstructions(){
  return `Natural informal language is a core requirement, not an optional command grammar.
Interpret meaning across slang, colloquialisms, contractions, filler words, disfluencies, spelling/grammar errors, indirect requests, paraphrases and contextual references.
Respect negation, units, explicit ordering and self-corrections; a speaker correcting a number is not requesting both numbers.
Ground intent in the actual app schema, record identities, active screen, conversation and supplied recent focus. Never use keyword/phrase matching or require exact command wording, internal identifiers, formal syntax or smaller requests.
Resolve contextual references only when the referent is unambiguous in that context. Never choose arbitrarily between plausible records or infer a missing consequential value.
Ask one plain intent question only for genuine unresolved ambiguity, not because input is informal or a model artifact failed validation.
Preserve all stated intents and unrelated data. If any consequential intent is ambiguous, clarify without partial execution.
Distinguish unsupported capabilities from misunderstanding. Explain actual capability boundaries honestly; never claim a supported operation is a hardware restriction.
Technical output/schema errors are the system's responsibility: correct the artifact internally without changing the user's original meaning. Never tell the user to use formal wording or break a request into smaller commands.`;
}
export function runtimePlanningInstructions(){
  return `${semanticLanguageInstructions()}
Action-specific JSON schema:${JSON.stringify(z.toJSONSchema(RuntimePlannerActionSchema))}
Use recordAdjust with adjustments:{numericField:signedDelta} for relative numeric changes, not replacement values or expressions.
Use exact record IDs from context. When a described name matches multiple records, ask which one and emit no actions.
Existing-record mutations also include match:{identifyingField:exactValueFromContext}; it must uniquely match that record. Include additional identifying fields only when the user specified them to resolve ambiguity.
Queries target a collectionList blockId, NEVER a collectionId. Use an existing list even if search controls are not enabled for filters.
For numeric row-to-row-field comparison use filters:[{field:<left numeric field>,operator:"lte",valueField:<right numeric field>}].
valueField means the other field on the SAME row, not a literal string and not another record. Never invent a constant threshold when records have individual thresholds.
Ground computed status questions in the fields' actual meaning and declared collection predicates, not a screen's name, static explanatory text or stale aggregate. A per-record threshold is NOT zero. Explicit zero/empty questions and record-specific targets are different predicates.
Saved screen filters are defaults, not the user's current intent. When answering an independent collection-wide question, set query:{replaceFilters:true,text:"",page:1,filters:[...]} with the complete intended predicate, including each row's own boundary field. This temporarily replaces saved filters without editing the app. Never carry an old search or zero-only filter into a new status question.
A question after a mutation requires query THEN read on post-mutation state, even when the result is empty or the changed record is no longer a match. Query all relevant records, not just the last edited record. A navigation-plus-question request requires both the requested screen and a grounded read; navigation alone is not an answer.
Use read/query for factual questions, never a response containing invented current numbers. The executor supplies the concise factual answer after execution.
Operators: lt means strictly less than (exclude equality); lte means at or below. gt means strictly greater; gte means at least. Do not interchange them.
For mutate-then-show requests apply mutations FIRST, then query and read, to answer using POST-MUTATION state. Honor explicitly requested different sequencing. Navigate to each target screen before its actions.
Resolve a relative change in the executor; never precompute an absolute replacement for a relative command.
Keep query text empty when asking for all matching rows rather than only the named mutated row.
Ready step shapes: {kind:"action",label,action}, {kind:"navigate",label,screenId}, {kind:"read",label,blockId}, {kind:"hub",label}.
No extra keys in steps or actions. Preserve unrelated records. A query/read is not a claim that a mutation executed.`;
}
export class RuntimeCommandClarification extends Error {}
export class RuntimeCommandPlanningError extends Error {
  constructor(){super("I couldn't safely validate an interpretation of that request. Nothing changed. You can retry the same request.");}
}
export function runtimeSemanticFocus(spec:AppSpec,records:Records){
  const focus=records.__manifestCommandContext;
  const visible=spec.screens.flatMap(s=>s.blocks).filter(b=>isVisible(b,records));
  const collection=spec.collections?.find(c=>c.id===focus?.record?.collectionId);
  const row=collection&&(records.__manifestCollections?.[collection.id]??[]).find((r:Records)=>r.id===focus.record.recordId);
  return {
    ...(row&&visible.some(b=>b.collectionId===collection!.id)?{
      collectionId:collection!.id,record:Object.fromEntries(["id",...collection!.fields.map(f=>f.key)].map(k=>[k,row[k]])),
    }:{}),
    blockId:visible.find(b=>b.id===focus?.blockId)?.id,
  };
}
/** A bounded artifact repair, not a relaxation of validation or a user wording requirement. */
export async function interpretRuntimeCommand(
  spec:AppSpec,records:Records,screenId:string,mode:RuntimeCommandMode,
  complete:(feedback?:string)=>Promise<string>,
  diagnostic?:(event:{attempt:number;stage:string;issueCodes:string[]})=>void,
):Promise<ValidatedRuntimeCommandPlan>{
  let feedback:string|undefined;
  for(let attempt=0;attempt<2;attempt++){
    // Provider/network errors are not retried here and never cause execution.
    const content=await complete(feedback);
    let stage="decode";
    try{
      const candidate=JSON.parse(content);
      stage="envelope";const plan=RuntimeCommandPlanSchema.parse(candidate);
      stage="actions";return validateRuntimeCommandPlan(spec,records,screenId,plan,mode);
    }catch(error){
      if(error instanceof RuntimeCommandClarification)
        return validateRuntimeCommandPlan(spec,records,screenId,{status:"clarification",message:"No changes have been made.",question:error.message,steps:[]},mode);
      diagnostic?.({attempt:attempt+1,stage,issueCodes:error instanceof z.ZodError
        ?[...new Set(error.issues.map(i=>i.code))]:["runtime_validation"]});
      feedback=(error instanceof Error?error.message:"Invalid plan").slice(0,1800);
    }
  }
  throw new RuntimeCommandPlanningError();
}

const rawStep = z.union([CalendarStepSchema,z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("action"),
    label: z.string().trim().min(1).max(120),
    action: z.record(z.string(), z.unknown()),
  }).strict(),
  z.object({
    kind: z.literal("navigate"),
    label: z.string().trim().min(1).max(120),
    screenId: z.string().min(1).max(80),
  }).strict(),
  z.object({
    kind: z.literal("hub"),
    label: z.string().trim().min(1).max(120),
  }).strict(),
  z.object({
    kind:z.literal("read"), label:z.string().trim().min(1).max(120),
    blockId:z.string().min(1).max(80),
  }).strict(),
])]);

export const RuntimeCommandPlanSchema = z.object({
  status: z.enum(["ready", "clarification", "unsupported", "response"]),
  message: z.string().trim().min(1).max(1000),
  question: z.string().trim().min(1).max(500).optional(),
  steps: z.array(rawStep).max(8),
}).strict().superRefine((plan, ctx) => {
  if (plan.status === "ready" && plan.steps.length === 0)
    ctx.addIssue({ code: "custom", message: "A ready plan needs at least one action or navigation step." });
  if (plan.status !== "ready" && plan.steps.length > 0)
    ctx.addIssue({ code: "custom", message: "Clarification, unsupported and response plans cannot contain actions." });
  if ((plan.status === "clarification") !== Boolean(plan.question))
    ctx.addIssue({ code: "custom", message: "A clarification plan needs one direct question." });
});

export type RuntimeCommandPlan = z.infer<typeof RuntimeCommandPlanSchema>;
export type RuntimeCommandStep = RuntimeCommandPlan["steps"][number];
export type RuntimeCommandMode = "hosted" | "standalone";

export type ValidatedRuntimeCommandPlan = {
  plan: RuntimeCommandPlan;
  actions: RuntimeAction[];
  requiresConfirmation: boolean;
  confirmationReasons: string[];
  finalScreenId: string;
  navigateToHub: boolean;
};

/**
 * Revalidates model output against the current app and simulates each action
 * against a private clone before any caller is allowed to persist it.
 */
export function validateRuntimeCommandPlan(
  spec: AppSpec,
  records: Records,
  activeScreenId: string,
  candidate: unknown,
  mode: RuntimeCommandMode = "hosted",
): ValidatedRuntimeCommandPlan {
  const plan = RuntimeCommandPlanSchema.parse(candidate);
  if (plan.status !== "ready") {
    return {
      plan, actions: [], requiresConfirmation: false, confirmationReasons: [],
      finalScreenId: activeScreenId, navigateToHub: false,
    };
  }
  if (!spec.screens.some(screen => screen.id === activeScreenId))
    throw new Error("The current screen is no longer available. Reload the app and retry.");
  if(plan.steps.some(s=>s.kind==="action"&&s.action.action==="undo")&&plan.steps.length!==1)
    throw new Error("Undo must be a separate command.");
  const calendarSteps=plan.steps.filter(s=>s.kind==="calendarCreate"||s.kind==="calendarRead");
  if(calendarSteps.length){
    if(mode!=="hosted")throw new Error("Calendar commands require the authenticated hosted companion. Standalone Calendar authorization is not implemented.");
    if(calendarSteps.filter(s=>s.kind==="calendarCreate").length>1)
      throw new RuntimeCommandClarification("Please confirm one Calendar event at a time so each external write has its own confirmation.");
    if(plan.steps.some(s=>s.kind==="action"))
      throw new RuntimeCommandClarification("Calendar writes cannot be atomic with app record changes. Which should I handle first?");
  }

  let simulated = structuredClone(records);
  let currentScreenId = activeScreenId;
  let navigateToHub = false;
  const actions: RuntimeAction[] = [];
  const confirmationReasons: string[] = [];

  for (let index = 0; index < plan.steps.length; index++) {
    const step = plan.steps[index]!;
    if(step.kind==="calendarRead"||step.kind==="calendarCreate"){
      try{
        const details=calendarStepDetails(step);
        // Full external details are rendered separately; never trust a model-written label.
        step.label=(step.kind==="calendarCreate"?`Create ${step.summary} on primary Calendar`:"Read requested primary Calendar events").slice(0,120);
        if(step.kind==="calendarCreate")confirmationReasons.push("Create one event in your primary Google Calendar");
        void details;
      }catch(error){throw new RuntimeCommandClarification(error instanceof Error?error.message:"Which date and timezone should Calendar use?");}
      continue;
    }
    if (step.kind === "navigate") {
      if (!spec.screens.some(screen => screen.id === step.screenId))
        throw new Error("The requested screen is not part of this app.");
      step.label=`Open ${spec.screens.find(s=>s.id===step.screenId)!.title}`;
      currentScreenId = step.screenId;
      continue;
    }
    if (step.kind === "hub") {
      if (mode !== "hosted") throw new Error("Manifest Hub navigation is only available in hosted apps.");
      if (index !== plan.steps.length - 1) throw new Error("Manifest Hub navigation must be the final command step.");
      navigateToHub = true;
      step.label="Open Manifest Hub";
      continue;
    }
    if(step.kind==="read"){
      const block=spec.screens.flatMap(s=>s.blocks).find(b=>b.id===step.blockId);
      if(!block||!isVisible(block,simulated))throw new Error("This information is not available.");
      step.label=`Read ${block.label}`;
      continue;
    }

    if (Object.hasOwn(step.action, "actionId"))
      throw new Error("The planner cannot assign action IDs.");
    // Losslessly resolve an older collection-scoped query only when there is one
    // visible list on the selected screen. Never guess among multiple controls.
    if(step.action.action==="query"&&step.action.collectionId&&!step.action.blockId&&!step.action.recordId){
      const lists=spec.screens.find(s=>s.id===currentScreenId)!.blocks.filter(b=>
        b.type==="collectionList"&&b.collectionId===step.action.collectionId&&isVisible(b,simulated));
      if(lists.length!==1)throw new Error("Choose which visible list to query.");
      step.action={...step.action,blockId:lists[0]!.id};
      delete step.action.collectionId;
    }
    const action = ActionSchema.parse(step.action);
    if (action.action === "tick")
      throw new Error("Timer background ticks are not user commands.");

    if (action.blockId) {
      const block = spec.screens.flatMap(screen => screen.blocks).find(item => item.id === action.blockId);
      if (!block) throw new Error("The requested control is not part of this app.");
      if (!spec.screens.find(screen => screen.id === currentScreenId)?.blocks.some(item => item.id === block.id))
        throw new Error(`Navigate to the screen containing ${block.label} before changing it.`);
      if (action.action === "adjust" && block.type !== "counter")
        throw new Error("A numeric adjustment is only valid for a counter.");
    }

    if (action.collectionId) {
      const collection = spec.collections?.find(item => item.id === action.collectionId);
      if (!collection) throw new Error("The requested collection is not part of this app.");
      const currentScreen = spec.screens.find(screen => screen.id === currentScreenId)!;
      if (!currentScreen.blocks.some(block => block.collectionId === collection.id&&isVisible(block,simulated)))
        throw new Error(`Navigate to a screen that contains ${collection.label} before changing it.`);
      if(action.match){
        if(Object.keys(action.match).some(key=>!collection.fields.some(f=>f.key===key)))
          throw new Error("Unknown identifying field");
        const matches=(simulated.__manifestCollections?.[collection.id]??[]).filter((row:Records)=>
          Object.entries(action.match!).every(([field,value])=>row[field]===value));
        if(matches.length>1)throw new RuntimeCommandClarification(`Which ${collection.label.toLowerCase()} record do you mean? Please add a distinguishing detail.`);
        if(matches.length!==1||matches[0].id!==action.recordId)
          throw new RuntimeCommandClarification("Which record do you mean? Please check its name or distinguishing details.");
      }
    }
    const targetBlock=spec.screens.flatMap(s=>s.blocks).find(b=>b.id===action.blockId);
    const targetCollection=spec.collections?.find(c=>c.id===action.collectionId);
    const row=targetCollection?(simulated.__manifestCollections?.[targetCollection.id]??[]).find((r:Records)=>r.id===action.recordId):undefined;
    const adjustmentDetail=action.adjustments?Object.entries(action.adjustments).map(([field,delta])=>
      `${targetCollection?.fields.find(f=>f.key===field)?.label??field}: ${row?.[field]} → ${row?.[field]+delta}`).join(", "):"";
    const detail=adjustmentDetail|| (action.values?JSON.stringify(action.values):action.query?JSON.stringify(action.query)
      :action.delta!==undefined?String(action.delta):action.recordId??(action.index!==undefined?String(action.index+1):""));
    const rowName=row&&targetCollection?.fields.find(f=>f.type==="text");
    step.label=`${action.action} ${targetBlock?.label??targetCollection?.label??""}${rowName?` (${String(row[rowName.key]).slice(0,60)})`:""}${detail?`: ${detail}`:""}`.slice(0,120);

    // App-level confirmations are computed by Manifest, never trusted from the model.
    if (action.action === "recordDelete") confirmationReasons.push(`Delete ${step.label}`);
    if (["recordUpdate","recordAdjust"].includes(action.action)) confirmationReasons.push(`Change ${step.label}`);
    if (action.action === "reset") confirmationReasons.push(`Reset ${step.label}`);

    simulated = applyAction(spec, simulated, action);
    actions.push(action);
    if(action.action==="query"&&action.blockId){
      const following=plan.steps[index+1];
      if(following?.kind!=="read"||following.blockId!==action.blockId){
        if(plan.steps.length>=8)throw new Error("A collection query needs a grounded read within the plan limit.");
        plan.steps.splice(index+1,0,{kind:"read",label:`Read ${targetBlock!.label}`,blockId:action.blockId});
      }
    }
  }

  return {
    plan, actions, requiresConfirmation: confirmationReasons.length > 0,
    confirmationReasons: [...new Set(confirmationReasons)],
    finalScreenId: currentScreenId, navigateToHub,
  };
}

/** One atomic pure transition shared by server and exports; storage belongs to caller. */
export function executeRuntimeCommand(
  spec:AppSpec, records:Records, screenId:string, candidate:unknown, commandId:string,
  confirmed:boolean, mode:RuntimeCommandMode="hosted",
) {
  if(!/^[a-zA-Z0-9_-]{8,100}$/.test(commandId))throw new Error("Invalid command identifier.");
  const receipt=`command:${commandId}`;
  if(records.__manifestRuntime?.receipts?.includes(receipt))
    return {records:structuredClone(records),finalScreenId:screenId,navigateToHub:false,querySummaries:[],duplicate:true};
  const validated=validateRuntimeCommandPlan(spec,records,screenId,candidate,mode);
  if(validated.plan.steps.some(s=>s.kind==="calendarRead"||s.kind==="calendarCreate"))
    throw new Error("Calendar operations must use the owner-authenticated external tool executor.");
  if(validated.requiresConfirmation&&!confirmed)throw new Error("Confirm the reviewed changes before executing.");
  let next=structuredClone(records);
  const querySummaries:string[]=[];
  let index=0;
  for(const step of validated.plan.steps){
    if(step.kind==="action")next=applyAction(spec,next,{...ActionSchema.parse(step.action),actionId:`${commandId}:${index++}`});
    if(step.kind==="read"){
      const block=spec.screens.flatMap(s=>s.blocks).find(b=>b.id===step.blockId)!;
      if(block.type==="collectionList"){
        querySummaries.push(collectionAnswer(spec,next,block));
      }else querySummaries.push(`${block.label}: ${JSON.stringify(getBlockValue(block,next,Date.now(),spec)).slice(0,900)}`);
    }
  }
  // Group multi-intent data actions into one undo; never undo the replay receipt.
  if(validated.actions.some(a=>!["query","dismissNotice"].includes(a.action))&&
    !(validated.actions.length===1&&validated.actions[0]?.action==="undo")){
    const before=structuredClone(records);
    delete before.__manifestRuntime;
    next.__manifestRuntime={...next.__manifestRuntime,undo:[
      ...(records.__manifestRuntime?.undo??[]),
      {inverse:{kind:"snapshot",data:before,processed:records.__manifestRuntime?.processed??{}},
        notices:records.__manifestRuntime?.notices??[],dismissed:records.__manifestRuntime?.dismissed??[]},
    ].slice(-30)};
  }
  next.__manifestRuntime={...next.__manifestRuntime,
    receipts:[...(next.__manifestRuntime?.receipts??[]),receipt].slice(-512)};
  // App-local focus is grounded in accepted execution, never guessed from text.
  // Retain no raw voice transcript or extra personal data.
  if(!(validated.actions.length===1&&validated.actions[0]?.action==="undo")){
    const lastMutation=[...validated.actions].reverse().find(a=>a.action.startsWith("record")&&a.action!=="recordDelete");
    const recordId=lastMutation?.recordId??(lastMutation?.action==="recordCreate"
      ?next.__manifestCollections?.[lastMutation.collectionId!]?.at(-1)?.id:undefined);
    next.__manifestCommandContext={
      ...next.__manifestCommandContext,screenId:validated.finalScreenId,
      ...(recordId?{record:{collectionId:lastMutation!.collectionId,recordId}}:{}),
      ...([...validated.actions].reverse().find(a=>a.blockId)?.blockId
        ?{blockId:[...validated.actions].reverse().find(a=>a.blockId)!.blockId}:{}),
    };
  }
  return {records:next,finalScreenId:validated.finalScreenId,navigateToHub:validated.navigateToHub,querySummaries,duplicate:false};
}
