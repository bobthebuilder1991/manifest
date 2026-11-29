import type { RequestHandler } from "express";
const buckets = new Map<string, { count: number; until: number }>();
export function deviceLimit(prefix: string, maximum: number, duration: number): RequestHandler {
  return (req, res, next) => {
    const now = Date.now(), key = prefix + ":" + (req.ip ?? req.socket.remoteAddress ?? "unknown");
    if (buckets.size > 1000) for (const [k, v] of buckets) if (v.until < now) buckets.delete(k);
    const old = buckets.get(key), current = old && old.until > now ? old : { count: 0, until: now + duration };
    buckets.set(key, current);
    if (++current.count > maximum) { res.status(429).json({ error: "Too many pairing attempts. Wait a minute before retrying." }); return; }
    next();
  };
}
export const pairingApprovalLimit = deviceLimit("approve", 10, 60_000);
