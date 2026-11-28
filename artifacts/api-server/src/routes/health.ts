import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger";

const router: IRouter = Router();

router.get("/healthz", (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
});

router.get("/readyz", async (_req,res) => {
  try {
    await pool.query("SELECT 1");
    res.json({status:"ready"});
  } catch (error) {
    logger.error({err:error},"Readiness check failed");
    res.status(503).json({status:"not_ready"});
  }
});

export default router;
