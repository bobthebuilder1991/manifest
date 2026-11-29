import { Router, type IRouter } from "express";
import { ApproveDevicePairBody, RevokeDeviceSessionParams } from "@workspace/api-zod";
import { getAuth } from "@clerk/express";
import { devicePairing } from "../lib/device-pairing";
import { HttpError } from "../lib/manifest-service";
import { pairingApprovalLimit } from "../lib/device-rate-limit";

export const manifestDeviceRouter: IRouter = Router();
manifestDeviceRouter.use("/device", (req, _res, next) => {
  // Only a real companion Clerk session can approve or manage device access.
  if (!getAuth(req).userId) throw new HttpError(401, "Sign in on the companion to approve a device.");
  next();
});
manifestDeviceRouter.post("/device/approve", pairingApprovalLimit, async (req, res) => {
  const input = ApproveDevicePairBody.parse(req.body);
  res.json(await devicePairing.approve(getAuth(req).userId!, input.userCode, input.microphoneConsent));
});
manifestDeviceRouter.get("/device/sessions", async (req, res) => res.json(await devicePairing.list(getAuth(req).userId!)));
manifestDeviceRouter.delete("/device/sessions/:id", async (req, res) => {
  await devicePairing.revoke(getAuth(req).userId!, RevokeDeviceSessionParams.parse(req.params).id);
  res.sendStatus(204);
});
