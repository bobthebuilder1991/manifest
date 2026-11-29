import { useCallback, useEffect, useState } from "react";
import { approveDevicePair, listDeviceSessions, revokeDeviceSession, type DeviceSession } from "@workspace/api-client-react";
import { Download, ShieldCheck, Glasses, Mic, Trash2, RefreshCw } from "lucide-react";
import { AppShell, PageHeader, ErrorPanel } from "@/components/manifest/app-shell";
import { apiUrl, errMsg } from "@/lib/api";

const CODE_RE = /^[A-Z0-9]{8}$/;

function fmt(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "Unknown" : d.toLocaleString();
}

export default function PairDevice() {
  const [code, setCode] = useState("");
  const [mic, setMic] = useState(false);
  const [control, setControl] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [approved, setApproved] = useState<DeviceSession | null>(null);

  const [sessions, setSessions] = useState<DeviceSession[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setSessions(await listDeviceSessions());
    } catch (e) {
      setLoadError(errMsg(e, "Could not load device sessions."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const normalized = code.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const valid = CODE_RE.test(normalized);
  const canSubmit = valid && control && !submitting;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setApproveError(null);
    setApproved(null);
    try {
      const s = await approveDevicePair({ userCode: normalized, microphoneConsent: mic, approved: true });
      setApproved(s);
      setCode("");
      setMic(false);
      setControl(false);
      void load();
    } catch (err) {
      setApproveError(errMsg(err, "Approval failed. Check the code on your glasses and try again."));
    } finally {
      setSubmitting(false);
    }
  }

  async function revoke(id: string) {
    setRevoking(id);
    setRevokeError(null);
    try {
      await revokeDeviceSession(id);
      await load();
    } catch (e) {
      setRevokeError(errMsg(e, "Could not revoke this session."));
    } finally {
      setRevoking(null);
    }
  }

  const active = (sessions ?? []).filter((s) => !s.revoked && new Date(s.expiresAt).getTime() > Date.now());
  const inactive = (sessions ?? []).filter((s) => !active.includes(s));

  return (
    <AppShell>
      <PageHeader eyebrow="Device pairing" title="Pair your glasses">
        Approve the eight-character code shown on your own Even glasses to hand them a one-hour session for your account.
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <section className="rise rounded-2xl border border-card-border bg-card p-5 sm:p-7" aria-labelledby="approve-h">
          <h2 id="approve-h" className="flex items-center gap-2 text-lg font-semibold"><Glasses className="h-5 w-5" /> Approve a code</h2>
          <form onSubmit={submit} className="mt-5 flex flex-col gap-5" noValidate>
            <div>
              <label htmlFor="pair-code" className="text-sm font-medium">Code on your glasses</label>
              <input
                id="pair-code"
                value={code}
                onChange={(e) => { setCode(e.target.value.toUpperCase().slice(0, 12)); setApproveError(null); }}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                inputMode="text"
                placeholder="ABCD1234"
                aria-describedby="pair-code-hint"
                aria-invalid={code.length > 0 && !valid}
                className="mt-2 w-full rounded-xl border border-input bg-background px-4 py-3 text-center font-mono text-2xl tracking-[0.35em] outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-testid="input-pair-code"
              />
              <p id="pair-code-hint" className="mt-2 text-[13px] text-muted-foreground">
                {code.length > 0 && !valid ? "Enter exactly eight letters or numbers." : "Only enter a code you are reading right now on glasses you are wearing. Never approve a code someone sent you."}
              </p>
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background/60 p-4">
              <input type="checkbox" checked={mic} onChange={(e) => setMic(e.target.checked)} className="mt-1 h-4 w-4 accent-[hsl(var(--foreground))]" data-testid="checkbox-microphone" />
              <span className="text-sm">
                <span className="flex items-center gap-1.5 font-medium"><Mic className="h-4 w-4" /> Allow voice recording (optional)</span>
                <span className="mt-1 block text-muted-foreground">Lets the glasses send dictation audio for transcription during this session. Off by default.</span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background/60 p-4">
              <input type="checkbox" checked={control} onChange={(e) => setControl(e.target.checked)} className="mt-1 h-4 w-4 accent-[hsl(var(--foreground))]" data-testid="checkbox-account-control" />
              <span className="text-sm">
                <span className="flex items-center gap-1.5 font-medium"><ShieldCheck className="h-4 w-4" /> I approve account control for one hour</span>
                <span className="mt-1 block text-muted-foreground">Required. This device may act as me under the terms below.</span>
              </span>
            </label>

            <ul className="list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-muted-foreground">
              <li>Lasts one hour: create, edit, save and operate your private apps, and use integrations you have already granted.</li>
              <li>No new OAuth connections or tool grants can be made from the device.</li>
              <li>Calendar writes still require your explicit review before anything is created.</li>
              <li>Credentials are held only in the Hub host's memory, never stored on disk. Pair again after the host closes.</li>
            </ul>

            {approveError && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" data-testid="status-approve-error">{approveError}</div>}
            {approved && (
              <div role="status" className="rounded-xl border border-accent bg-accent/20 p-3 text-sm" data-testid="status-approved">
                Approved. Your glasses should connect shortly. Session expires {fmt(approved.expiresAt)}.
              </div>
            )}

            <button type="submit" disabled={!canSubmit} className="rounded-full bg-primary px-5 py-3 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40" data-testid="button-approve">
              {submitting ? "Approving..." : "Approve this device"}
            </button>
          </form>
        </section>

        <div className="flex flex-col gap-6">
          <section className="rise rounded-2xl border border-card-border bg-card p-5 sm:p-7" aria-labelledby="sessions-h">
            <div className="flex items-center justify-between gap-2">
              <h2 id="sessions-h" className="text-lg font-semibold">Approved sessions</h2>
              <button type="button" onClick={() => void load()} disabled={loading} className="rounded-full border border-border p-2 text-muted-foreground hover:bg-muted disabled:opacity-50" aria-label="Refresh sessions" data-testid="button-refresh-sessions">
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
            <div className="mt-4" aria-live="polite">
              {loading && !sessions ? (
                <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />)}</div>
              ) : loadError ? (
                <ErrorPanel message={loadError} onRetry={() => void load()} />
              ) : sessions && sessions.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground" data-testid="text-no-sessions">No devices paired. Approved sessions will appear here.</p>
              ) : (
                <ul className="space-y-2">
                  {[...active, ...inactive].map((s) => {
                    const isActive = active.includes(s);
                    return (
                      <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/60 p-3" data-testid={`row-session-${s.id}`}>
                        <div className="min-w-0 text-sm">
                          <div className="flex items-center gap-2">
                            <span className={`inline-block h-2 w-2 rounded-full ${isActive ? "bg-chart-1" : "bg-muted-foreground/40"}`} />
                            <span className="font-medium">{s.revoked ? "Revoked" : isActive ? "Active" : "Expired"}</span>
                            <span className="font-mono text-[11px] text-muted-foreground">#{s.id.slice(-6)}</span>
                          </div>
                          <div className="mt-0.5 text-[12px] text-muted-foreground">
                            {isActive ? "Expires" : "Ended"} {fmt(s.expiresAt)} · Recording {s.microphoneConsent ? "allowed" : "off"}
                          </div>
                        </div>
                        {isActive && (
                          <button type="button" onClick={() => void revoke(s.id)} disabled={revoking === s.id} className="flex items-center gap-1.5 rounded-full border border-destructive/40 px-3 py-1.5 text-[13px] text-destructive hover:bg-destructive/5 disabled:opacity-50" data-testid={`button-revoke-${s.id}`}>
                            <Trash2 className="h-3.5 w-3.5" /> {revoking === s.id ? "Revoking..." : "Revoke"}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {revokeError && <p role="alert" className="mt-3 text-sm text-destructive" data-testid="status-revoke-error">{revokeError}</p>}
            </div>
          </section>

          <section className="rise rounded-2xl border border-card-border bg-card p-5 sm:p-7">
            <h2 className="text-lg font-semibold">Get the Hub app</h2>
            <p className="mt-2 text-sm text-muted-foreground">Install the official Manifest Hub package on your Even glasses, open it, and it will show a pairing code. The download is only available once the service has been rebuilt and published.</p>
            <a href={apiUrl("/device/package")} download className="mt-4 inline-flex items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium hover:bg-muted" data-testid="link-download-hub">
              <Download className="h-4 w-4" /> Download Hub package
            </a>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
