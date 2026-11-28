import type { Request } from "express";
import { getAuth } from "@clerk/express";
import { GetAppParams } from "@workspace/api-zod";
import { HttpError } from "./manifest-service";

export function identity(req: Request) {
  const userId = getAuth(req).userId;
  if (!userId) throw new HttpError(401, "Sign in to manage your apps.");
  return userId;
}
export const routeId = (req: Request) => GetAppParams.parse(req.params).id;
