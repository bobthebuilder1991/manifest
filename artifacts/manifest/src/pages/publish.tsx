import { useState } from "react";
import { Link, useParams } from "wouter";
import { ArrowLeft, CheckCircle2, AlertTriangle, XCircle, Download, Link2, Copy, Loader2, ShieldCheck, Package } from "lucide-react";
import {
  getGetAppQueryKey, useExportApp, useGetApp, useRevokeShare, useShareApp, useValidateApp,
  type ExportResult, type ReleaseCheck, type ValidationReport,
} from "@workspace/api-client-react";
import { AppShell, ErrorPanel, PageHeader } from "@/components/manifest/app-shell";
import { Eyebrow } from "@/components/manifest/brand";
import { Button } from "@/components/ui/button";
import { basePath, errMsg } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

function CheckRow({ c }: { c: ReleaseCheck }) {
  const Icon = c.status === "pass" ? CheckCircle2 : c.status === "warning" ? AlertTriangle : XCircle;
  return (
    <li className="flex gap-3 py-3" data-testid={`row-check-${c.name}`}>
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", c.status === "pass" ? "text-emerald-700" : c.status === "warning" ? "text-amber-600" : "text-destructive")} />
      <div><div className="text-[14px] font-medium">{c.name} <span className="ml-1 font-mono text-[10.5px] uppercase text-muted-foreground">{c.status}</span></div><div className="text-[13px] text-muted-foreground">{c.detail}</div></div>
    </li>
  );
}

function Report({ r }: { r: ValidationReport }) {
  return (
    <div>
      <div className={cn("rounded-lg px-3 py-2 text-[13.5px] font-medium", r.valid ? "bg-emerald-700/10 text-emerald-800" : "bg-destructive/10 text-destructive")} data-testid="status-valid">
        {r.valid ? "Definition schema is valid. Review the release gates below." : "Blocked: fix the items below first."}
      </div>
      <ul className="divide-y divide-border">{r.checks.map((c) => <CheckRow key={c.name} c={c} />)}</ul>
      <div className="mt-2 grid grid-cols-2 gap-2 text-[12.5px]">
        <Gate label="Simulator verified" ok={r.simulatorVerified} />
        <Gate label="Hardware verified" ok={r.hardwareVerified} />
      </div>
    </div>
  );
}

function Gate({ label, ok }: { label: string; ok: boolean }) {
  return <div className={cn("rounded-lg border px-3 py-2", ok ? "border-emerald-700/30 text-emerald-800" : "border-amber-500/40 text-amber-800")}>{label}: <span className="font-medium">{ok ? "yes" : "not yet"}</span></div>;
}

export default function Publish() {
  const { id = "" } = useParams<{ id: string }>();
  const app = useGetApp(id, { query: { enabled: !!id, queryKey: getGetAppQueryKey(id) } });
  const validate = useValidateApp();
  const exp = useExportApp();
  const share = useShareApp();
  const revoke = useRevokeShare();
  const { toast } = useToast();
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (app.isError) return <AppShell><ErrorPanel message={errMsg(app.error)} onRetry={() => app.refetch()} /></AppShell>;
  const a = app.data;

  return (
    <AppShell>
      <Link href={`/studio/${id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="link-back-studio"><ArrowLeft className="h-4 w-4" />Back to studio</Link>
      <PageHeader eyebrow="Publish" title={a ? <>Ship <span className="text-accent">{a.name}</span></> : "Loading"}>
        Validate, export the source, and request a package. Every gate reports what it actually checked.
      </PageHeader>
      {err && <p className="mb-4 text-[13px] text-destructive" role="alert">{err}</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-card-border bg-card p-5">
            <div className="flex items-center justify-between">
              <div><Eyebrow>Step 1</Eyebrow><h2 className="text-lg font-semibold">Release gates</h2></div>
              <Button onClick={() => { setErr(null); validate.mutate({ id }, { onSuccess: setReport, onError: (e) => setErr(errMsg(e)) }); }} disabled={validate.isPending || !a} data-testid="button-validate">
                {validate.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-1.5 h-4 w-4" />}Run validation
              </Button>
            </div>
            <div className="mt-4">{report ? <Report r={report} /> : <p className="text-sm text-muted-foreground">Not run yet for this session.</p>}</div>
          </section>

          <section className="rounded-2xl border border-card-border bg-card p-5">
            <div className="flex items-center justify-between">
              <div><Eyebrow>Step 2</Eyebrow><h2 className="text-lg font-semibold">Export and package</h2></div>
              <Button onClick={() => { setErr(null); exp.mutate({ id }, { onSuccess: (r) => { setResult(r); setReport(r.report); }, onError: (e) => setErr(errMsg(e)) }); }} disabled={exp.isPending || !a} data-testid="button-export">
                {exp.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Package className="mr-1.5 h-4 w-4" />}{exp.isPending ? "Exporting" : "Export"}
              </Button>
            </div>
            {exp.isPending && <p className="mt-3 text-[13px] text-muted-foreground">Building source and attempting to package. Packaging can take a while and may fail; you will see the actual outcome.</p>}
            {result && (
              <div className="mt-4 space-y-3" data-testid="panel-export-result">
                <p className="text-[14px]">{result.message}</p>
                <div className="flex flex-wrap gap-2">
                  <a href={result.sourceUrl} download className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm hover:bg-muted" data-testid="link-download-source"><Download className="h-4 w-4" />Source</a>
                  {result.packaged && result.packageUrl ? (
                    <a href={result.packageUrl} download className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm text-primary-foreground" data-testid="link-download-package"><Download className="h-4 w-4" />Package (.ehpk)</a>
                  ) : (
                    <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm text-amber-800" data-testid="status-not-packaged">Not packaged</span>
                  )}
                </div>
                <div className="grid gap-2 text-[12.5px] sm:grid-cols-3" data-testid="release-stages">
                  {([
                    ["Package Ready",result.releaseStages.packageReady],
                    ["Beta Tested",result.releaseStages.betaTested],
                    ["Approved for Publication",result.releaseStages.approvedForPublication],
                  ] as const).map(([label,ready])=><div key={label} className={cn("rounded-lg border px-3 py-2",ready?"border-emerald-700/30 text-emerald-800":"border-amber-500/40 text-amber-800")}>{label}: <span className="font-medium">{ready?"yes":"not yet"}</span></div>)}
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="space-y-6">
          <section className="rounded-2xl border border-card-border bg-card p-5">
            <Eyebrow>Private sharing</Eyebrow>
            <h2 className="text-lg font-semibold">Share the definition</h2>
            <p className="mt-1 text-[13.5px] text-muted-foreground">Anyone with the link can preview the design and, after signing in, remix their own copy. Your records are never included.</p>
            {shareUrl && (
              <div className="mt-3 flex items-center gap-2 rounded-lg bg-muted p-2 pl-3">
                <span className="flex-1 truncate font-mono text-[12px]" data-testid="text-share-url">{shareUrl}</span>
                <Button size="icon" variant="ghost" onClick={() => navigator.clipboard.writeText(shareUrl).then(() => toast({ title: "Link copied" }))} data-testid="button-copy-share"><Copy className="h-4 w-4" /></Button>
              </div>
            )}
            <div className="mt-3 flex gap-2">
              <Button variant="outline" disabled={share.isPending || !a} onClick={() => share.mutate({ id }, { onSuccess: (r) => setShareUrl(/^https?:/.test(r.path) ? r.path : `${window.location.origin}${basePath}${r.path.startsWith("/") ? r.path : `/${r.path}`}`), onError: (e) => setErr(errMsg(e)) })} data-testid="button-share">
                <Link2 className="mr-1.5 h-4 w-4" />{shareUrl ? "Refresh link" : "Create link"}
              </Button>
              <Button variant="ghost" className="text-destructive" disabled={revoke.isPending || !a} onClick={() => revoke.mutate({ id }, { onSuccess: () => { setShareUrl(null); toast({ title: "Sharing revoked", description: "Previous links no longer work." }); }, onError: (e) => setErr(errMsg(e)) })} data-testid="button-revoke">
                Revoke
              </Button>
            </div>
          </section>

          <section className="rounded-2xl border border-dashed border-border p-5 text-[13.5px]">
            <Eyebrow>Guidance</Eyebrow>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-muted-foreground">
              <li>Run validation. Blocked checks must be fixed in the studio before export.</li>
              <li>Download the source. It is a standard Even Hub project you can open with the official CLI.</li>
              <li>If packaging fails here, package locally with the Even Hub CLI from the source.</li>
              <li>Test in the official simulator, then on your G2. Neither is claimed until you have done it.</li>
            </ol>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
