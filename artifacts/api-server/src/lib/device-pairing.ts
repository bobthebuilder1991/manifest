import { createHash, randomBytes, randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { HttpError } from "./manifest-service";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const code = () => Array.from(randomBytes(8), n => "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"[n % 32]).join("");
// Session credentials stay in host memory; no SDK/browser storage is assumed encrypted.
export const PAIR_TTL = 5 * 60_000, DEVICE_TTL = 60 * 60_000;
type Row = { id: string; owner_id: string | null; secret_hash: string; code_hash: string;
  session_hash: string | null; expires_at: Date; session_expires_at: Date | null;
  redeemed_at: Date | null; revoked_at: Date | null; microphone_consent: boolean };
const view = (r: Row) => ({ id: r.id, expiresAt: (r.session_expires_at ?? r.expires_at).toISOString(),
  microphoneConsent: r.microphone_consent, revoked: !!r.revoked_at });
export function createDevicePairing(database = pool, now = () => Date.now()) {
  async function transaction<T>(work: (client: Pick<typeof pool, "query">) => Promise<T>) {
    const client = await database.connect();
    try { await client.query("BEGIN"); const result = await work(client); await client.query("COMMIT"); return result; }
    catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
  }
  return {
    async begin() {
      const deviceId = randomUUID(), deviceSecret = randomBytes(32).toString("base64url"), userCode = code();
      const expiresAt = new Date(now() + PAIR_TTL);
      await database.query(`INSERT INTO manifest_device_links(id,code_hash,secret_hash,expires_at) VALUES($1,$2,$3,$4)`,
        [deviceId, hash(userCode), hash(deviceSecret), expiresAt]);
      return { deviceId, deviceSecret, userCode, expiresAt: expiresAt.toISOString() };
    },
    async approve(owner: string, userCode: string, microphoneConsent: boolean) {
      const normalized = userCode.toUpperCase().replace(/[\s-]/g, "");
      if (!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/.test(normalized)) throw new HttpError(400, "Enter the exact eight-character code on your glasses.");
      return transaction(async client => {
        const { rows } = await client.query<Row>("SELECT * FROM manifest_device_links WHERE code_hash=$1 FOR UPDATE", [hash(normalized)]);
        const r = rows[0];
        if (!r || r.expires_at.getTime() <= now() || r.revoked_at) throw new HttpError(410, "Pairing expired or unavailable. Start a new code on the glasses.");
        if (r.owner_id || r.redeemed_at) throw new HttpError(409, "This code was already approved. Start a new pairing if needed.");
        const expiry = new Date(now() + DEVICE_TTL);
        const result = await client.query<Row>(`UPDATE manifest_device_links SET owner_id=$2,microphone_consent=$3,session_expires_at=$4 WHERE id=$1 RETURNING *`,
          [r.id, owner, microphoneConsent, expiry]);
        return view(result.rows[0]!);
      });
    },
    async redeem(deviceId: string, deviceSecret: string) {
      return transaction(async client => {
        const { rows } = await client.query<Row>("SELECT * FROM manifest_device_links WHERE id=$1 AND secret_hash=$2 FOR UPDATE",
          [deviceId, hash(deviceSecret)]);
        const r = rows[0];
        if (!r || r.revoked_at || r.expires_at.getTime() <= now()) throw new HttpError(410, "Pairing expired or unavailable. Request a new code.");
        if (r.redeemed_at) throw new HttpError(409, "Pairing already redeemed. Credentials are never delivered twice.");
        if (!r.owner_id) return { status: "pending" as const };
        if (!r.session_expires_at || r.session_expires_at.getTime() <= now()) throw new HttpError(410, "Session expired.");
        const token = "mh_" + randomBytes(32).toString("base64url");
        await client.query("UPDATE manifest_device_links SET redeemed_at=$2,session_hash=$3 WHERE id=$1", [r.id, new Date(now()), hash(token)]);
        return { status: "paired" as const, token, expiresAt: r.session_expires_at.toISOString(), microphoneConsent: r.microphone_consent };
      });
    },
    async authenticate(token: string) {
      if (!/^mh_[A-Za-z0-9_-]{43}$/.test(token)) throw new HttpError(401, "Pair this host again.");
      const { rows } = await database.query<Row>("SELECT * FROM manifest_device_links WHERE session_hash=$1", [hash(token)]);
      const r = rows[0];
      if (!r?.owner_id || !r.redeemed_at || r.revoked_at || !r.session_expires_at || r.session_expires_at.getTime() <= now())
        throw new HttpError(401, "Device session expired or revoked. Pair this host again.");
      return { ownerId: r.owner_id, sessionId: r.id, microphoneConsent: r.microphone_consent, view: view(r) };
    },
    async list(owner: string) {
      const { rows } = await database.query<Row>("SELECT * FROM manifest_device_links WHERE owner_id=$1 ORDER BY session_expires_at DESC LIMIT 50", [owner]);
      return rows.map(view);
    },
    async revoke(owner: string, id: string) {
      const r = await database.query("UPDATE manifest_device_links SET revoked_at=$3 WHERE id=$1 AND owner_id=$2", [id, owner, new Date(now())]);
      if (!r.rowCount) throw new HttpError(404, "Device session not found.");
    },
  };
}
export const devicePairing = createDevicePairing();
