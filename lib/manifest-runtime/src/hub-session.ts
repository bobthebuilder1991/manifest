import {z} from "zod";

export const HubIntentSchema=z.object({
  kind:z.enum(["create","edit","launch","operate","hub","prepare","confirm","cancel","clarification"]),
  message:z.string().min(1).max(2000),
  prompt:z.string().max(6000).optional(),
  appId:z.string().optional(),
}).strict();
export type HubIntent=z.infer<typeof HubIntentSchema>;
export function groundedHubIntent(raw:unknown,apps:readonly {id:string}[],activeId?:string,pending=false):HubIntent{
  const intent=HubIntentSchema.parse(raw);
  if(intent.appId&&!apps.some(a=>a.id===intent.appId))throw Error("The requested app is not in your accessible library.");
  if((intent.kind==="confirm"||intent.kind==="cancel")&&!pending)
    return{kind:"clarification",message:"There is no pending review. What would you like to do?"};
  if(["edit","operate","prepare"].includes(intent.kind))intent.appId??=activeId;
  if(["edit","launch","operate","prepare"].includes(intent.kind)&&!intent.appId)
    return{kind:"clarification",message:"Which app do you mean? Select it from your library or tell me its name."};
  if(intent.appId&&!apps.some(a=>a.id===intent.appId))throw Error("App is no longer accessible.");
  if(["create","edit","operate"].includes(intent.kind)&&!intent.prompt?.trim())
    throw Error("The interpreter did not return an actionable request.");
  return intent;
}

/** Locks accepted work before the first await; never silently queues duplicate confirmations. */
export function createHubGate(){
  let running=false,epoch=0;
  return{
    busy:()=>running,
    invalidate:()=>{epoch++;},
    async run<T>(work:(isCurrent:()=>boolean)=>Promise<T>):Promise<T|undefined>{
      if(running)throw Error("Please wait for the current request to finish.");
      running=true;const version=epoch;
      try{return await work(()=>version===epoch);}finally{running=false;}
    },
  };
}
