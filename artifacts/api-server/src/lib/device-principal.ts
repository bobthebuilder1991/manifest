import type { Request } from "express";

// Not a client-supplied header/property and not a synthetic Clerk identity.
const principals = new WeakMap<Request, { ownerId: string; sessionId: string; microphoneConsent: boolean }>();
export const devicePrincipal = (req: Request) => principals.get(req);
export function bindDevicePrincipal(req: Request, principal: NonNullable<ReturnType<typeof devicePrincipal>>) {
  principals.set(req, principal);
}
