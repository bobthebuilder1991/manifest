import { Copy, CheckCircle2, Circle } from "lucide-react";
import { useGetManifestStatus, useGetManifestSummary } from "@workspace/api-client-react";
import { AppShell, ErrorPanel, PageHeader } from "@/components/manifest/app-shell";
import { Eyebrow, StatusDot } from "@/components/manifest/brand";
import { Button } from "@/components/ui/button";
import { errMsg } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { CalendarConnection } from "@/components/manifest/calendar-connection";

export default function Settings() {
  const summary = useGetManifestSummary();
  const status = useGetManifestStatus();
  const { toast } = useToast();
  const hasApp = (summary.data?.apps ?? 0) > 0;
  const steps = [
    { t: "Describe your first tool", d: "Type or dictate it on the dashboard.", done: hasApp },
    { t: "Run it in the studio", d: "Use the controls; values save to your account.", done: hasApp },
    { t: "Validate and export", d: "Check release gates on the Publish page.", done: false },
    { t: "Connect your glasses", d: "Press Connect Even G2 in the studio when you are ready.", done: false },
  ];

  return (
    <AppShell>
      <PageHeader eyebrow="Settings" title="Your workspace" />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-card-border bg-card p-5">
          <Eyebrow>Getting started</Eyebrow>
          <ol className="mt-3 space-y-3">
            {steps.map((s) => (
              <li key={s.t} className="flex gap-3">
                {s.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-700" /> : <Circle className="mt-0.5 h-4 w-4 text-muted-foreground" />}
                <div><div className="text-[14px] font-medium">{s.t}</div><div className="text-[13px] text-muted-foreground">{s.d}</div></div>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-2xl border border-card-border bg-card p-5">
          <CalendarConnection />
          <div className="mt-6 border-t border-border pt-4">
          <Eyebrow>Account identity</Eyebrow>
          <h2 className="mt-1 text-lg font-semibold">Your user id</h2>
          {summary.isError ? <ErrorPanel message={errMsg(summary.error)} onRetry={() => summary.refetch()} /> : (
            <div className="mt-3 flex items-center gap-2 rounded-lg bg-muted p-2 pl-3">
              <span className="flex-1 truncate font-mono text-[13px]" data-testid="text-user-id">{summary.isLoading ? "loading" : summary.data?.userId}</span>
              <Button size="icon" variant="ghost" disabled={!summary.data} onClick={() => summary.data && navigator.clipboard.writeText(summary.data.userId).then(() => toast({ title: "User id copied" }))} data-testid="button-copy-user-id"><Copy className="h-4 w-4" /></Button>
            </div>
          )}
          <div className="mt-3 flex items-center gap-2 font-mono text-[12.5px]"><StatusDot tone={status.data ? "ok" : "off"} />calendar: {status.data?.calendar ?? "unknown"}</div>
          </div>
        </section>

        <section className="rounded-2xl border border-card-border bg-card p-5 lg:col-span-2">
          <Eyebrow>Platform roadmap and status</Eyebrow>
          {status.isError ? <div className="mt-3"><ErrorPanel message={errMsg(status.error)} onRetry={() => status.refetch()} /></div> : status.isLoading ? <div className="mt-3 h-24 animate-pulse rounded-lg bg-muted" /> : (
            <ul className="mt-3 grid gap-3 md:grid-cols-2">
              {status.data?.roadmap.map((r) => (
                <li key={r.name} className="rounded-xl border border-border p-4" data-testid={`row-roadmap-${r.name}`}>
                  <div className="flex items-center gap-2 text-[14px] font-medium"><StatusDot tone={r.status === "pass" ? "ok" : r.status === "warning" ? "warn" : "bad"} />{r.name}<span className="ml-auto font-mono text-[10.5px] uppercase text-muted-foreground">{r.status}</span></div>
                  <p className="mt-1 text-[13px] text-muted-foreground">{r.detail}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
