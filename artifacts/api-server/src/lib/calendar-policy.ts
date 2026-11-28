import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { HttpError } from "./manifest-service";

export const calendarScope = "https://www.googleapis.com/auth/calendar.events";
export type CalendarConfig = { clientId: string; clientSecret: string; redirectUri: string; key: Buffer };
export function calendarConfig(): CalendarConfig | null {
  const { GOOGLE_CALENDAR_CLIENT_ID: clientId, GOOGLE_CALENDAR_CLIENT_SECRET: clientSecret,
    GOOGLE_CALENDAR_REDIRECT_URI: redirectUri, CALENDAR_TOKEN_ENCRYPTION_KEY: key } = process.env;
  if (!clientId || !clientSecret || !redirectUri || !key) return null;
  try {
    const url = new URL(redirectUri);
    if (url.protocol !== "https:" || url.pathname !== "/api/manifest/calendar/callback" || url.search || url.hash || url.username || url.password) return null;
    if (!/^[A-Za-z0-9+/]{43}=$/.test(key) || Buffer.from(key, "base64").length !== 32) return null;
    return { clientId, clientSecret, redirectUri, key: Buffer.from(key, "base64") };
  } catch { return null; }
}
export const calendarSetupMessage = "Personal Google Calendar is not configured. The builder must configure GOOGLE_CALENDAR_CLIENT_ID, GOOGLE_CALENDAR_CLIENT_SECRET, GOOGLE_CALENDAR_REDIRECT_URI and CALENDAR_TOKEN_ENCRYPTION_KEY. The workspace connector is never used.";
export const opaque = () => randomBytes(32).toString("base64url");
export const digest = (value: string) => createHash("sha256").update(value).digest("base64url");
export function seal(value: unknown, owner: string, key: Buffer) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(owner));
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}
export function unseal<T>(value: string, owner: string, key: Buffer): T {
  try {
    const [version, iv, tag, data] = value.split(".");
    if (version !== "v1" || !iv || !tag || !data) throw new Error();
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(owner)); decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8"));
  } catch { throw new HttpError(409, "Calendar credentials cannot be opened. Disconnect and reconnect your account."); }
}
