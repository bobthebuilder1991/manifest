import {Router,type IRouter} from "express";
import {PlanHostedRuntimeCommandBody,PlanHostedRuntimeCommandResponse,
  ExecuteHostedRuntimeCommandBody,ExecuteHostedRuntimeCommandResponse,
  PlanStandaloneRuntimeCommandBody,PlanStandaloneRuntimeCommandResponse} from "@workspace/api-zod";
import {costlyLimit} from "./manifest";
import {identity,routeId} from "../lib/manifest-identity";
import {consumeBetaCredits} from "../lib/manifest-beta-policy";
import {ownedApp} from "../lib/manifest-service";
import {planOwnedRuntime,executeOwnedRuntime,generateRuntimePlan} from "../lib/runtime-command-service";

export function createRuntimeCommandRouter(operations={plan:planOwnedRuntime,execute:executeOwnedRuntime}):IRouter{
const router:IRouter=Router();
// Same-origin authenticated companion service only; no public API keys or permissive CORS.
router.post("/runtime/standalone-plan",costlyLimit,async(req,res)=>{
  const input=PlanStandaloneRuntimeCommandBody.parse(req.body);
  await consumeBetaCredits(identity(req),2);
  res.json(PlanStandaloneRuntimeCommandResponse.parse(await generateRuntimePlan(input.command,input.spec,input.records,input.activeScreenId,"standalone")));
});
router.post("/apps/:id/runtime/plan",costlyLimit,async(req,res)=>{
  const input=PlanHostedRuntimeCommandBody.parse(req.body),owner=identity(req),id=routeId(req);
  await ownedApp(id,owner); // isolation before spending or model access
  await consumeBetaCredits(owner,2);
  const plan=await operations.plan(owner,id,input.command,input.activeScreenId,input.messages,undefined,input.timeZone);
  res.json(PlanHostedRuntimeCommandResponse.parse(plan));
});
router.post("/apps/:id/runtime/execute",async(req,res)=>{
  const input=ExecuteHostedRuntimeCommandBody.parse(req.body);
  res.json(ExecuteHostedRuntimeCommandResponse.parse(await operations.execute(identity(req),routeId(req),input.planToken,input.confirmed,input.cancelled)));
});
return router;
}
export default createRuntimeCommandRouter();
