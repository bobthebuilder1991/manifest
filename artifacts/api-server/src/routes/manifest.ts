import { Router, type Request, type Response, type NextFunction, type IRouter } from "express";
import { and, desc, eq } from "drizzle-orm";
import { db, manifestApps, manifestVersions, manifestConfirmations } from "@workspace/db";
import { AppSpecSchema, applyAction } from "@workspace/manifest-runtime";
import {
  ComposeAppBody, ComposeAppResponse, GetAppParams, GetAppResponse, ListAppsResponse, UpdateAppBody,
  RollbackAppBody, RunAppActionBody, GetVersionsResponse, GetTemplatesResponse, GetManifestSummaryResponse,
  GetManifestStatusResponse, ValidateAppResponse, ShareAppResponse, GetSharedAppResponse,
} from "@workspace/api-zod";
import { randomBytes } from "node:crypto";
import { appView, ownedApp, createOwnedApp, newVersion, generateApp, editOwnedApp, examplePrompts, validationReport, HttpError } from "../lib/manifest-service";
import calendarRouter from "./manifest-calendar";
import exportRouter from "./manifest-export";
import voiceRouter from "./manifest-voice";
import runtimeCommandRouter from "./manifest-runtime-command";
import { calendarConfig } from "../lib/calendar-policy";
import { calendarOwnerLock } from "../lib/calendar-service";
import { identity, routeId, authenticatedOwner } from "../lib/manifest-identity";
import { devicePrincipal } from "../lib/device-principal";
import { manifestDeviceRouter } from "./manifest-device";
import { acquireBetaOperationLease, consumeBetaCredits, releaseBetaOperationLease } from "../lib/manifest-beta-policy";
import { betaTesterAllowed } from "../lib/manifest-beta-rules";
import {PlanHubCommandBody,PlanHubCommandResponse} from "@workspace/api-zod";
import {interpretHub} from "../lib/hub-planner";
export { identity, routeId } from "../lib/manifest-identity";

export const manifestRouter: IRouter = Router();
manifestRouter.use((req,res,next) => {
  if (process.env.NODE_ENV !== "production") { next(); return; }
  const userId=authenticatedOwner(req);
  if (!userId) { res.status(401).json({error:"Sign in to access the controlled beta."}); return; }
  if (!betaTesterAllowed(userId,process.env.MANIFEST_BETA_TESTER_IDS)) {
    res.status(403).json({error:"This account is not enabled for the controlled beta."}); return;
  }
  next();
});
const asyncLimit = new Map<string, number>();
export async function costlyLimit(req: Request, res: Response, next: NextFunction) {
  const key = identity(req);
  if (process.env.NODE_ENV === "production") {
    try {
      const leaseId=await acquireBetaOperationLease(key);
      if (!leaseId) throw new HttpError(503,"Shared beta operation lease could not be created.");
      res.once("finish",()=>{ void releaseBetaOperationLease(leaseId); });
      next();
    } catch(error) { next(error); }
    return;
  }
  const count = asyncLimit.get(key) ?? 0;
  if (count >= 2) { next(new HttpError(429,"Two operations already running. Wait before retrying.")); return; }
  asyncLimit.set(key,count+1);
  res.once("finish",() => { const remaining=(asyncLimit.get(key)??1)-1; if(remaining<=0) asyncLimit.delete(key); else asyncLimit.set(key,remaining); });
  next();
}
manifestRouter.get("/status", (_req,res) => {
  res.json(GetManifestStatusResponse.parse({
    ai:process.env.AI_INTEGRATIONS_OPENAI_BASE_URL?"configured":"not_configured",
    auth:"Clerk", calendar:calendarConfig()?"per_user_oauth_configured":"per_user_oauth_configuration_required",
    sdk:"@evenrealities/even_hub_sdk 0.0.16; CLI 0.2.0",
    display:"576 × 288 · monochrome green · browser approximation",
    hardware:"not_verified",simulator:"not_verified",
    roadmap:[
      {name:"Creation and Studio",status:"pass",detail:"LLM-backed schema generation, validation/repair, saved versions and records-preserving rollback implemented."},
      {name:"Safe runtime",status:"pass",detail:"Typed collections, stable choices/references, timezone-aware date filters, search/sort/pagination, aggregates, bounded foreground record effects and undo. No arbitrary generated code."},
      {name:"Voice creation",status:"warning",detail:"Consent-based browser and official Even SDK dictation with editable transcripts. SDK PCM/event fixtures verified; physical G2 microphone capture remains unverified. No streaming conversation."},
      {name:"Calendar",status:calendarConfig()?"warning":"blocked",detail:"Isolated per-user OAuth, explicit tool grants and one-use event confirmations implemented. Each user must authorize their own Google account. Live authorization requires a dedicated Google OAuth client and encryption key; workspace access is disabled."},
      {name:"Standalone publishing",status:"warning",detail:"Build and official .ehpk packaging available on request; integration-dependent exports are blocked. Manual portal submission only."},
      {name:"Offline",status:"warning",detail:"Offline standalone runtime with local records. Browser offline editing uses cached local records only; no background sync."},
      {name:"Gmail, Outlook, Notion, weather",status:"blocked",detail:"Roadmap only. Not connected or implemented; no simulated live data."},
      {name:"Device verification",status:"blocked",detail:"Official simulator and physical G2/R1 verification remain required."},
      {name:"Production readiness",status:"warning",detail:"Requires signed-in journey testing, multi-user provider OAuth, voice/device QA and operational hardening."},
    ],
  }));
});
manifestRouter.get("/templates", (_req,res) => res.json(GetTemplatesResponse.parse(examplePrompts)));
manifestRouter.get("/shared/:token", async (req,res) => {
  const token = String(req.params.token);
  if (!/^[a-f0-9]{48}$/.test(token)) throw new HttpError(404,"Share link not found");
  const [app] = await db.select().from(manifestApps).where(eq(manifestApps.shareToken,token));
  if (!app) throw new HttpError(404,"Share link revoked or not found");
  res.setHeader("Cache-Control","no-store");
  res.json(GetSharedAppResponse.parse({spec:app.spec,version:app.version}));
});
manifestRouter.use((req,res,next) => {
  if (!authenticatedOwner(req)) { res.status(401).json({error:"Sign in to create and manage your apps."}); return; }
  res.setHeader("Cache-Control","no-store");
  if (!["GET","HEAD"].includes(req.method)) {
    const site = req.get("sec-fetch-site");
    if (site === "cross-site" && !devicePrincipal(req)) { res.status(403).json({error:"Cross-site writes are not permitted."}); return; }
  }
  next();
});
manifestRouter.get("/summary",async (req,res) => {
  const apps = await db.select().from(manifestApps).where(eq(manifestApps.ownerId,identity(req)));
  res.json(GetManifestSummaryResponse.parse({apps:apps.length,favorites:apps.filter(a=>a.favorite).length,versions:apps.reduce((n,a)=>n+a.version,0),userId:identity(req)}));
});
manifestRouter.get("/apps",async (req,res) => {
  const apps = await db.select().from(manifestApps).where(eq(manifestApps.ownerId,identity(req))).orderBy(desc(manifestApps.updatedAt));
  res.json(ListAppsResponse.parse(apps.map(appView)));
});
manifestRouter.post("/hub/plan",costlyLimit,async(req,res)=>{
  const input=PlanHubCommandBody.parse(req.body),owner=identity(req);
  const active=input.activeAppId?await ownedApp(input.activeAppId,owner):undefined;
  await consumeBetaCredits(owner,1);
  const rows=await db.select({id:manifestApps.id,name:manifestApps.name,description:manifestApps.description})
    .from(manifestApps).where(eq(manifestApps.ownerId,owner)).limit(201);
  if(rows.length>200&&!active)throw new HttpError(409,"Open the desired app in your library first; voice library context is limited to 200 apps.");
  const context=(rows.length>200&&active?[active]:rows).map(a=>({id:a.id,name:a.name.slice(0,160),description:a.description.slice(0,300)}));
  res.json(PlanHubCommandResponse.parse(await interpretHub(input,context)));
});
manifestRouter.post("/compose",costlyLimit,async (req,res) => {
  const input = ComposeAppBody.parse(req.body);
  await consumeBetaCredits(identity(req),2);
  if ((input.messages?.length??0)>20) throw new HttpError(400,"Conversation too long. Start a new request.");
  if(input.appId) {
    const result=await editOwnedApp(identity(req),input.appId,input.prompt,undefined,input.messages);
    res.json(ComposeAppResponse.parse(result)); return;
  }
  const history=(input.messages??[]).map(m=>({role:m.role,content:m.content.slice(0,6000)}));
  const result = await generateApp(input.prompt,undefined,history);
  if (result.kind==="clarification" || !result.spec) {
    res.json(ComposeAppResponse.parse({kind:"clarification",message:result.message,questions:result.questions??[]})); return;
  }
  const conversation=[...history,{role:"user" as const,content:input.prompt},{role:"assistant" as const,content:result.message}].slice(-40);
  const app = await createOwnedApp(result.spec,identity(req),input.prompt,conversation);
  res.json(ComposeAppResponse.parse({kind:"created",message:result.message,app:appView(app)}));
});
manifestRouter.get("/apps/:id",async(req,res) => res.json(GetAppResponse.parse(appView(await ownedApp(routeId(req),identity(req))))));
manifestRouter.patch("/apps/:id",async(req,res) => {
  const input=UpdateAppBody.parse(req.body);
  const updated=await calendarOwnerLock(identity(req),async tx=>{
    const [app]=await tx.select().from(manifestApps).where(and(eq(manifestApps.id,routeId(req)),eq(manifestApps.ownerId,identity(req)))).for("update");
    if(!app) throw new HttpError(404,"App not found");
    // Hosted Calendar tools can be granted explicitly to legacy apps without rewriting their definitions.
    if(input.permissions) await tx.update(manifestConfirmations).set({consumed:true}).where(eq(manifestConfirmations.appId,app.id));
    const [row]=await tx.update(manifestApps).set({...input,updatedAt:new Date()}).where(and(eq(manifestApps.id,app.id),eq(manifestApps.ownerId,identity(req)))).returning();
    return row!;
  });
  res.json(GetAppResponse.parse(appView(updated)));
});
manifestRouter.delete("/apps/:id",async(req,res) => {
  const app=await ownedApp(routeId(req),identity(req));
  await db.delete(manifestApps).where(and(eq(manifestApps.id,app.id),eq(manifestApps.ownerId,identity(req))));
  res.sendStatus(204);
});
manifestRouter.post("/apps/:id/duplicate",async(req,res) => {
  const original=await ownedApp(routeId(req),identity(req));
  const spec=AppSpecSchema.parse({...original.spec,name:`${original.name.slice(0,14)} copy`});
  res.status(201).json(GetAppResponse.parse(appView(await createOwnedApp(spec,identity(req),"Duplicated definition; no private records copied."))));
});
manifestRouter.get("/apps/:id/versions",async(req,res) => {
  const app=await ownedApp(routeId(req),identity(req));
  const versions=await db.select().from(manifestVersions).where(eq(manifestVersions.appId,app.id)).orderBy(desc(manifestVersions.version));
  res.json(GetVersionsResponse.parse(versions.map(v=>({version:v.version,note:v.note,createdAt:v.createdAt.toISOString()}))));
});
manifestRouter.post("/apps/:id/rollback",async(req,res) => {
  const app=await ownedApp(routeId(req),identity(req));
  const input=RollbackAppBody.parse(req.body);
  const [version]=await db.select().from(manifestVersions).where(and(eq(manifestVersions.appId,app.id),eq(manifestVersions.version,input.version)));
  if(!version) throw new HttpError(404,"Version not found");
  const updated=await newVersion(app,AppSpecSchema.parse(version.spec),`Restored definition v${version.version}; all records preserved.`);
  res.json(GetAppResponse.parse(appView(updated)));
});
manifestRouter.post("/apps/:id/action",async(req,res) => {
  const input=RunAppActionBody.parse(req.body);
  const updated=await db.transaction(async tx => {
    const [app]=await tx.select().from(manifestApps).where(and(eq(manifestApps.id,routeId(req)),eq(manifestApps.ownerId,identity(req)))).for("update");
    if(!app) throw new HttpError(404,"App not found");
    let records: ReturnType<typeof applyAction>;
    try {
      records=applyAction(AppSpecSchema.parse(app.spec),app.records,input as any);
    } catch(error) {
      throw new HttpError(400,error instanceof Error?error.message:"Action is not valid for this app.");
    }
    const [row]=await tx.update(manifestApps).set({records,updatedAt:new Date()}).where(eq(manifestApps.id,app.id)).returning();
    return row!;
  });
  res.json(GetAppResponse.parse(appView(updated)));
});
manifestRouter.post("/apps/:id/validate",async(req,res) => {
  const app=await ownedApp(routeId(req),identity(req)); res.json(ValidateAppResponse.parse(validationReport(app.spec)));
});
manifestRouter.post("/apps/:id/share",async(req,res) => {
  const app=await ownedApp(routeId(req),identity(req));
  const token=app.shareToken??randomBytes(24).toString("hex");
  await db.update(manifestApps).set({shareToken:token}).where(eq(manifestApps.id,app.id));
  res.json(ShareAppResponse.parse({path:`/shared/${token}`}));
});
manifestRouter.delete("/apps/:id/share",async(req,res) => {
  const app=await ownedApp(routeId(req),identity(req));
  await db.update(manifestApps).set({shareToken:null}).where(eq(manifestApps.id,app.id)); res.sendStatus(204);
});
manifestRouter.post("/shared/:token",async(req,res) => {
  const [app]=await db.select().from(manifestApps).where(eq(manifestApps.shareToken,String(req.params.token)));
  if(!app) throw new HttpError(404,"Share link not found");
  res.status(201).json(GetAppResponse.parse(appView(await createOwnedApp(AppSpecSchema.parse(app.spec),identity(req),"Remixed shared definition; private records not copied."))));
});
manifestRouter.use(manifestDeviceRouter);
manifestRouter.use(calendarRouter);
manifestRouter.use(exportRouter);
manifestRouter.use(voiceRouter);
manifestRouter.use(runtimeCommandRouter);
