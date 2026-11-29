import type { Request } from "express";
import { getAuth } from "@clerk/express";
import { GetAppParams } from "@workspace/api-zod";
import { HttpError } from "./manifest-service";
import { devicePrincipal } from "./device-principal";

export function authenticatedOwner(req: Request) {
  return devicePrincipal(req)?.ownerId ?? getAuth(req).userId;
}

export function identity(req: Request) {
  const userId = authenticatedOwner(req);
  if (!userId) throw new HttpError(401, "Sign in to manage your apps.");
  return userId;
}
export const routeId = (req: Request) => GetAppParams.parse(req.params).id;
