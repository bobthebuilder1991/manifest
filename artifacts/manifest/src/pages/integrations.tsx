import { useGetManifestStatus } from "@workspace/api-client-react";
import { AppShell, ErrorPanel, PageHeader } from "@/components/manifest/app-shell";
import { Eyebrow, StatusDot, toneFor } from "@/components/manifest/brand";
import { errMsg } from "@/lib/api";

const ROWS: { key: "ai" | "auth" | "calendar" | "hardware" | "simulator" | "sdk" | "display"; name: string; perm: string }[] = [
  { key: "ai", name: "Language model", perm: "Receives your prompts and conversation to write tool definitions. Never receives your records." },
  { key: "auth", name: "Accounts", perm: "Signs you in. Your user id scopes every tool and record." },
  { key: "calendar", name: "Personal Google Calendar", perm: "Connect your own Google account in Settings, then grant calendar.read or calendar.write per tool. Workspace credentials are never used." },
  { key: "sdk", name: "Even Hub SDK", perm: "Used for exported source and packaging." },
  { key: "simulator", name: "Official simulator", perm: "Not run by this website. Verification is reported only when it really happened." },
  { key: "hardware", name: "G2 hardware", perm: "Connected only when you press Connect in the studio." },
  { key: "display", name: "Display target", perm: "576 x 288 monochrome green. Browser preview approximates it." },
];

export default function Integrations() {
  const s = useGetManifestStatus();
  return (
    <AppShell>
      <PageHeader eyebrow="Integrations" title="What is connected, honestly">Every status below comes straight from the server. Nothing is marked ready unless it is.</PageHeader>
      {s.isError ? <ErrorPanel message={errMsg(s.error)} onRetry={() => s.refetch()} /> : (
        <div className="overflow-hidden rounded-2xl border border-card-border bg-card">
          {ROWS.map((r) => {
            const v = s.data?.[r.key];
            return (
              <div key={r.key} className="grid gap-2 border-b border-border p-5 last:border-0 md:grid-cols-[220px_1fr_260px] md:items-center" data-testid={`row-integration-${r.key}`}>
                <div className="font-medium">{r.name}</div>
                <div className="text-[13.5px] text-muted-foreground">{r.perm}</div>
                <div className="flex items-center gap-2 font-mono text-[12.5px]">
                  {s.isLoading ? <span className="h-4 w-32 animate-pulse rounded bg-muted" /> : <><StatusDot tone={toneFor(v ?? "")} /><span data-testid={`status-${r.key}`}>{v ?? "unknown"}</span></>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="mt-8 rounded-2xl border border-dashed border-border p-5 text-[13.5px] text-muted-foreground">
        <Eyebrow>Permissions model</Eyebrow>
        <p className="mt-2">A tool can only ask for permissions declared in its definition. You grant them per tool in the studio, and the server re-checks that what you grant is a subset of what was declared. Calendar writes always need your explicit confirmation of the exact title and times.</p>
      </div>
    </AppShell>
  );
}
