import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { CalendarDays, ShieldCheck, Loader2, ExternalLink } from "lucide-react";
import {
  getGetAppCalendarQueryKey, useCreateCalendarEvent, useGetAppCalendar, useUpdateApp, useGetCalendarConnection,
  type AppUpdatePermissionsItem, type CalendarWriteResult, type ManifestApp,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { errMsg, errStatus, useInvalidateApps } from "@/lib/api";

export function CalendarPanel({ app }: { app: ManifestApp }) {
  const declared = ["calendar.read","calendar.write"] as const;
  const granted = app.permissions ?? [];
  const update = useUpdateApp();
  const invalidate = useInvalidateApps();
  const [permErr, setPermErr] = useState<string | null>(null);
  const [fetchOn, setFetchOn] = useState(false);
  const connection = useGetCalendarConnection({ query: { retry: false, refetchInterval: 15000 } });
  const connected = !!connection.data?.connected;
  const qc = useQueryClient();
  const canRead = granted.includes("calendar.read");
  const canWrite = granted.includes("calendar.write");
  const cal = useGetAppCalendar(app.id, undefined, { query: { enabled: fetchOn && canRead && connected, queryKey: [...getGetAppCalendarQueryKey(app.id), connection.data?.connectionId], retry: false } });

  const [summary, setSummary] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [pendingConfirm, setPendingConfirm] = useState<{ res: CalendarWriteResult; summary: string; start: string; end: string } | null>(null);
  const [writeMsg, setWriteMsg] = useState<string | null>(null);
  const [writeErr, setWriteErr] = useState<string | null>(null);
  const write = useCreateCalendarEvent();
  useEffect(() => {
    setPendingConfirm(null); setFetchOn(false); setWriteMsg(null); setWriteErr(null);
    qc.removeQueries({ queryKey: getGetAppCalendarQueryKey(app.id) });
  }, [app.id, app.version, app.permissions.join(","), connection.data?.connectionId, connected, qc]);


  function toggle(p: AppUpdatePermissionsItem, on: boolean) {
    setPermErr(null);
    const next = (on ? Array.from(new Set([...granted, p])) : granted.filter((x) => x !== p)).filter((x): x is AppUpdatePermissionsItem => declared.includes(x as AppUpdatePermissionsItem));
    update.mutate({ id: app.id, data: { permissions: next } }, { onSuccess: () => invalidate(app.id), onError: (e) => setPermErr(errMsg(e)) });
    if (p === "calendar.read" && !on) setFetchOn(false);
    setPendingConfirm(null);
  }

  function request() {
    setWriteErr(null); setWriteMsg(null);
    const s = new Date(start), e = new Date(end);
    if (!summary.trim() || Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return setWriteErr("Add a title, start and end.");
    if (e <= s) return setWriteErr("End must be after start.");
    const body = { summary: summary.trim(), start: s.toISOString(), end: e.toISOString() };
    write.mutate({ id: app.id, data: body }, {
      onSuccess: (res) => {
        if (res.status === "confirmation_required" && res.confirmationToken) setPendingConfirm({ res, ...body });
        else setWriteMsg(res.message);
      },
      onError: (err) => { setPendingConfirm(null); setWriteErr(errMsg(err)); },
    });
  }

  function confirm() {
    if (!pendingConfirm?.res.confirmationToken) return;
    write.mutate({ id: app.id, data: { confirmationToken: pendingConfirm.res.confirmationToken } }, {
      onSuccess: (res) => { setPendingConfirm(null); setWriteMsg(res.message); setSummary(""); setStart(""); setEnd(""); if (fetchOn) cal.refetch();
        if(res.status==="created")window.dispatchEvent(new window.CustomEvent("manifest:calendar-updated",{detail:{appId:app.id}})); },
      onError: (err) => { setPendingConfirm(null); setWriteErr(errMsg(err)); },
    });
  }

  const status = errStatus(cal.error);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-border p-4 text-sm">
        {connected ? `Using your Google account: ${connection.data?.account}` : connection.data?.message ?? (connection.isError ? errMsg(connection.error) : "Checking your personal Calendar connection…")}
        <Link href="/settings" className="ml-2 underline">Manage your Calendar connection</Link>
      </div>
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="mb-3 flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4 text-accent" />Optional Calendar tools for this app</div>
        <p className="mb-2 text-xs text-muted-foreground">Off until you grant access. These grants also allow reviewed voice or typed Calendar commands without changing your app definition.</p>
        {(["calendar.read", "calendar.write"] as const).filter((p) => declared.includes(p)).map((p) => (
          <label key={p} className="flex items-center justify-between gap-4 py-2 text-[14px]">
            <span><span className="font-mono text-[13px]">{p}</span><span className="block text-[12px] text-muted-foreground">{p === "calendar.read" ? "List upcoming events when you press Load." : "Create events, always after you confirm exact details."}</span></span>
            <Switch checked={granted.includes(p)} disabled={update.isPending} onCheckedChange={(v) => toggle(p, v)} data-testid={`switch-permission-${p}`} />
          </label>
        ))}
        {permErr && <p className="mt-2 text-[12.5px] text-destructive">{permErr}</p>}
      </div>

      {canRead && (
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-medium"><CalendarDays className="h-4 w-4" />Upcoming events</div>
            <Button size="sm" variant="outline" onClick={() => (fetchOn ? cal.refetch() : setFetchOn(true))} disabled={cal.isFetching || !connected} data-testid="button-load-calendar">
              {cal.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : fetchOn ? "Refresh" : "Load events"}
            </Button>
          </div>
          {!fetchOn && <p className="mt-2 text-[12.5px] text-muted-foreground">Nothing is read until you press Load.</p>}
          {cal.isError && (
            <div className="mt-3 rounded-lg bg-destructive/5 p-3 text-[13px]" data-testid="text-calendar-error">
              <div className="text-destructive">{errMsg(cal.error)}</div>
              {status === 409 && <div className="mt-1 text-muted-foreground">Connect or reconnect your own Google account in <Link href="/settings" className="underline">Settings</Link>.</div>}
            </div>
          )}
          {cal.data && connected && canRead && fetchOn && (
            <ul className="mt-3 divide-y divide-border">
              {cal.data.events.length === 0 && <li className="py-3 text-[13px] text-muted-foreground">No upcoming events.</li>}
              {cal.data.events.map((ev) => (
                <li key={ev.id} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
                  <span><span className="font-medium">{ev.summary}</span><span className="block font-mono text-[11.5px] text-muted-foreground">{new Date(ev.start).toLocaleString()} to {new Date(ev.end).toLocaleTimeString()}</span></span>
                  {ev.htmlLink && <a href={ev.htmlLink} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground"><ExternalLink className="h-4 w-4" /></a>}
                </li>
              ))}
              <li className="pt-2 font-mono text-[10.5px] text-muted-foreground">source: {cal.data.source}</li>
            </ul>
          )}
        </div>
      )}

      {canWrite && (
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="font-medium">Add an event</div>
          <p className="text-[12.5px] text-muted-foreground">Nothing is written until you confirm on the next step.</p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
            <Input placeholder="Title" maxLength={150} value={summary} onChange={(e) => setSummary(e.target.value)} className="sm:col-span-3" data-testid="input-event-summary" />
            <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} data-testid="input-event-start" />
            <Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} data-testid="input-event-end" />
            <Button onClick={request} disabled={!connected || write.isPending || !!pendingConfirm} data-testid="button-request-event">Review</Button>
          </div>
          {pendingConfirm && (
            <div className="mt-4 rounded-lg border-2 border-accent/50 bg-accent/5 p-4 text-[13.5px]" data-testid="panel-confirm-event">
              <div className="font-medium">Confirm this calendar write</div>
              <dl className="mt-2 grid grid-cols-[70px_1fr] gap-1 font-mono text-[12.5px]">
                <dt className="text-muted-foreground">title</dt><dd>{pendingConfirm.summary}</dd>
                <dt className="text-muted-foreground">start</dt><dd>{new Date(pendingConfirm.start).toLocaleString()}</dd>
                <dt className="text-muted-foreground">end</dt><dd>{new Date(pendingConfirm.end).toLocaleString()}</dd>
              </dl>
              <p className="mt-2 text-muted-foreground">{pendingConfirm.res.message}</p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={confirm} disabled={write.isPending} className="bg-accent text-accent-foreground hover:bg-accent/90" data-testid="button-confirm-event">{write.isPending ? "Writing" : "Confirm and create"}</Button>
                <Button size="sm" variant="ghost" onClick={() => setPendingConfirm(null)} data-testid="button-cancel-event">Cancel</Button>
              </div>
            </div>
          )}
          {writeMsg && <p className="mt-3 text-[13px] text-emerald-700">{writeMsg}</p>}
          {writeErr && <p className="mt-3 text-[13px] text-destructive">{writeErr}</p>}
        </div>
      )}
    </div>
  );
}
