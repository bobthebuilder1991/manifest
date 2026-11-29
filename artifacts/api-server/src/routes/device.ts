import { Router, type IRouter, type RequestHandler } from "express";
import cors from "cors";
import { RedeemDevicePairBody } from "@workspace/api-zod";
import { devicePairing } from "../lib/device-pairing";
import { bindDevicePrincipal, devicePrincipal } from "../lib/device-principal";
import { HttpError } from "../lib/manifest-service";
import { manifestRouter } from "./manifest";
import { fileURLToPath } from "node:url";
import { access } from "node:fs/promises";
import { deviceLimit as limit } from "../lib/device-rate-limit";

// No ambient browser identity is accepted here. Cross-origin access is limited
// to this namespace and requires an opaque, owner-approved, short-lived token.
export const deviceRouter: IRouter = Router();
deviceRouter.use(cors({ origin: "*", credentials: false, methods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "X-Manifest-Device-Token", "Accept"] }));
deviceRouter.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
deviceRouter.post("/pair", limit("pair", 10, 60_000), async (_req, res) => res.json(await devicePairing.begin()));
deviceRouter.post("/redeem", limit("redeem", 180, 60_000), async (req, res) => {
  const input = RedeemDevicePairBody.parse(req.body);
  res.json(await devicePairing.redeem(input.deviceId, input.deviceSecret));
});
deviceRouter.get("/package", async (_req, res) => {
  const filename = fileURLToPath(new URL("./native-hub/Manifest-Hub.ehpk", import.meta.url));
  try { await access(filename); } catch { throw new HttpError(503, "The native Hub package has not been built in this release."); }
  res.download(filename, "Manifest-Hub.ehpk");
});
const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const token = req.get("X-Manifest-Device-Token") ?? "";
    const principal = await devicePairing.authenticate(token);
    bindDevicePrincipal(req, principal); next();
  } catch (e) { next(e); }
};
deviceRouter.get("/session", authenticate, async (req, res) => {
  const present = await devicePairing.authenticate(req.get("X-Manifest-Device-Token")!);
  res.json(present.view);
});
deviceRouter.delete("/session", authenticate, async (req, res) => {
  const p = devicePrincipal(req)!; await devicePairing.revoke(p.ownerId, p.sessionId); res.sendStatus(204);
});
// Deliberately NOT a general API proxy. No OAuth setup, grants, sharing,
// destructive library management, administration, or public submission.
export function deviceRouteAllowed(method: string, path: string) {
  const app = "/apps/[a-fA-F0-9-]{36}";
  return method === "GET" && (path === "/apps" || path === "/calendar/connection" ||
    new RegExp(`^${app}(?:/calendar)?$`).test(path) || /^\/download\/[a-zA-Z0-9_-]{16,128}\/(?:source|package)$/.test(path)) ||
    method === "POST" && (["/hub/plan", "/compose", "/transcribe"].includes(path) ||
      new RegExp(`^${app}/(?:action|validate|export|runtime/(?:plan|execute))$`).test(path));
}
deviceRouter.use("/runtime", authenticate, (req, res, next) => {
  if (!deviceRouteAllowed(req.method, req.path)) { res.status(403).json({ error: "This action requires the signed-in companion." }); return; }
  if (req.path === "/transcribe" && !devicePrincipal(req)!.microphoneConsent) {
    res.status(403).json({ error: "Recording was not authorized during pairing. Use typed input or pair again with recording consent." }); return;
  }
  next();
}, manifestRouter);
