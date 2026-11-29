import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger";
import { inspectBetaStorage, type BetaStorageStatus } from "../lib/manifest-beta-storage";
import {execFile} from "node:child_process";

let converterCheck:Promise<void>|undefined;
function converterReady(){
  if(!converterCheck)converterCheck=new Promise<void>((resolve,reject)=>{
    execFile("ffmpeg",["-version"],{timeout:5000,maxBuffer:32768},error=>{
      if(error){converterCheck=undefined;reject(new Error("Audio converter not ready"));}else resolve();
    });
  });
  return converterCheck;
}

export function createHealthRouter(deps: {
  database: () => Promise<unknown>;
  betaStorage: () => Promise<BetaStorageStatus>;
  production: () => boolean;
  audio?:()=>Promise<void>;
} = {
  database: () => pool.query("SELECT 1"),
  betaStorage: inspectBetaStorage,
  production: () => process.env.NODE_ENV === "production",
  audio: converterReady,
}): IRouter {
const router: IRouter = Router();

router.get("/healthz", (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
});

router.get("/readyz", async (_req,res) => {
  try {
    await deps.database();
    await deps.audio?.();
    if (deps.production()) {
      const betaStorage = await deps.betaStorage();
      if (!betaStorage.ready) {
        res.status(503).json({ status: "not_ready", betaStorage: betaStorage.reason });
        return;
      }
    }
    res.json({status:"ready"});
  } catch (error) {
    logger.error({err:error},"Readiness check failed");
    res.status(503).json({status:"not_ready"});
  }
});

return router;
}
export default createHealthRouter();
