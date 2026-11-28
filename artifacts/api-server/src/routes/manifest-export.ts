import { Router, type IRouter } from "express";
import { readFile } from "node:fs/promises";
import { ExportAppResponse } from "@workspace/api-zod";
import { buildRelease, downloadCache } from "../lib/manifest-export";
import { HttpError, ownedApp } from "../lib/manifest-service";
import { identity, routeId, costlyLimit } from "./manifest";
import { consumeBetaCredits } from "../lib/manifest-beta-policy";

const router:IRouter=Router();
router.post("/apps/:id/export",costlyLimit,async(req,res)=>{
  const app=await ownedApp(routeId(req),identity(req));
  await consumeBetaCredits(identity(req),1);
  res.json(ExportAppResponse.parse(await buildRelease(app)));
});
router.get("/download/:key/:kind",async(req,res)=>{
  const key=String(req.params.key),kind=String(req.params.kind);
  const cached=downloadCache.get(key);
  if(!cached||cached.ownerId!==identity(req))throw new HttpError(404,"Export not found. Generate it again.");
  if(Date.now()-cached.createdAt>3600000){downloadCache.delete(key);throw new HttpError(410,"Export expired. Generate it again.");}
  if(!["source","package"].includes(kind))throw new HttpError(404,"File not found");
  const path=kind==="source"?cached.source:cached.ehpk;
  if(!path)throw new HttpError(404,"No official package was generated");
  res.type(kind==="source"?"application/zip":"application/octet-stream");
  res.attachment(kind==="source"?"manifest-source.zip":"manifest-app.ehpk");
  res.send(await readFile(path));
});
export default router;
