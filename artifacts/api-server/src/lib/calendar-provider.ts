import { z } from "zod";
import { calendarScope, type CalendarConfig } from "./calendar-policy";
import { HttpError } from "./manifest-service";

const tokenSchema = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1).optional(),
  expires_in: z.number().positive().max(31536000), scope: z.string().optional(),
  token_type: z.string().refine(s => s.toLowerCase() === "bearer"),
});
export type CalendarTokens = z.infer<typeof tokenSchema>;
export class CalendarAuthorizationError extends HttpError {
  constructor() { super(409, "Google Calendar authorization expired or was revoked. Reconnect your account."); }
}
export interface CalendarProvider {
  authorization(config: CalendarConfig, state: string, challenge: string): string;
  exchange(config: CalendarConfig, code: string, verifier: string): Promise<CalendarTokens>;
  account(access: string): Promise<{ subject: string; account: string }>;
  refresh(config: CalendarConfig, refresh: string): Promise<CalendarTokens>;
  revoke(token: string): Promise<boolean>;
  request(access: string, path: string, init?: RequestInit): Promise<Response>;
}
// No provider body, token, code, URL with credentials, or transport error escapes this module.
async function safeFetch(url: string, init: RequestInit = {}) {
  try { return await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(15000) }); }
  catch { throw new HttpError(502, "Google Calendar is unavailable. No automatic write retry was performed."); }
}
async function tokens(config: CalendarConfig, params: Record<string, string>) {
  const response = await safeFetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...params }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as { error?: string };
    if (error.error === "invalid_grant") throw new CalendarAuthorizationError();
    throw new HttpError(502, "Google could not authorize Calendar. Try connecting again later.");
  }
  const data = tokenSchema.safeParse(await response.json().catch(() => null));
  if (!data.success) throw new HttpError(502, "Google returned an invalid authorization response.");
  return data.data;
}
export const googleCalendarProvider: CalendarProvider = {
  authorization(config, state, challenge) {
    return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
      client_id: config.clientId, redirect_uri: config.redirectUri, response_type: "code",
      scope: `openid email ${calendarScope}`, access_type: "offline", prompt: "consent select_account",
      state, code_challenge: challenge, code_challenge_method: "S256",
    })}`;
  },
  exchange: (config, code, verifier) => tokens(config, { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: config.redirectUri }),
  refresh: (config, refresh) => tokens(config, { grant_type: "refresh_token", refresh_token: refresh }),
  async account(access) {
    const res = await safeFetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${access}` } });
    if (!res.ok) throw new HttpError(502, "Google account identity could not be verified.");
    const parsed = z.object({ sub: z.string().min(1), email: z.email(), email_verified: z.literal(true) }).safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw new HttpError(502, "Google account identity could not be verified.");
    return { subject: parsed.data.sub, account: parsed.data.email };
  },
  async revoke(token) {
    try {
      const res = await safeFetch("https://oauth2.googleapis.com/revoke", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }),
      });
      return res.ok;
    } catch { return false; }
  },
  request: (access, path, init = {}) => safeFetch(`https://www.googleapis.com${path}`, {
    ...init, headers: { ...init.headers, Authorization: `Bearer ${access}` },
  }),
};
