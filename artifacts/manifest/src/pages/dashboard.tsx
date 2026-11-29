import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { useGetManifestSummary, useGetTemplates, useListApps } from "@workspace/api-client-react";
import { useUser } from "@clerk/react";
import { AppShell, ErrorPanel, PageHeader } from "@/components/manifest/app-shell";
import { ComposePanel } from "@/components/manifest/compose-panel";
import { AppCard, AppCardSkeleton } from "@/components/manifest/app-card";
import { Eyebrow } from "@/components/manifest/brand";
import { errMsg } from "@/lib/api";

export default function Dashboard() {
  const { user } = useUser();
  const apps = useListApps();
  const summary = useGetManifestSummary();
  const templates = useGetTemplates();
  const recent = [...(apps.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);
  const name = user?.firstName;

  return (
    <AppShell>
      <PageHeader eyebrow="Dashboard" title={<>{name ? `${name}, what` : "What"} should your glasses <span className="text-accent">do</span> next?</>}>
        Say it or type it. You will see the definition and a running preview before anything goes near your face.
      </PageHeader>
      <Link href="/hub" className="mb-6 block rounded-xl border border-accent/40 bg-accent/5 p-4 font-semibold" data-testid="link-glasses-hub">Open glasses-first Manifest Hub →</Link>

      <div className="grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="rise min-w-0"><ComposePanel templates={templates.data} /></div>
        <div className="grid grid-cols-3 gap-px self-start overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-1">
          {[["Tools", summary.data?.apps], ["Favorites", summary.data?.favorites], ["Saved versions", summary.data?.versions]].map(([k, v]) => (
            <div key={k as string} className="bg-card p-4">
              <Eyebrow>{k}</Eyebrow>
              <div className="mt-1 font-display text-3xl font-semibold tabular-nums" data-testid={`text-stat-${String(k).toLowerCase().replace(" ", "-")}`}>
                {summary.isLoading ? <span className="inline-block h-7 w-10 animate-pulse rounded bg-muted" /> : v ?? "--"}
              </div>
            </div>
          ))}
        </div>
      </div>

      <section className="mt-14">
        <div className="mb-5 flex items-end justify-between">
          <div><Eyebrow>Recent</Eyebrow><h2 className="mt-1 text-2xl font-semibold">Your library</h2></div>
          <Link href="/library" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="link-all-apps">All tools <ArrowRight className="h-4 w-4" /></Link>
        </div>
        {apps.isError ? (
          <ErrorPanel message={errMsg(apps.error)} onRetry={() => apps.refetch()} />
        ) : apps.isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <AppCardSkeleton key={i} />)}</div>
        ) : recent.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-10 text-center">
            <div className="mx-auto mb-4 hud-screen aspect-[2/1] max-w-[260px] rounded-lg p-4 text-left"><pre className="hud-text !text-[11px]">{"NOTHING HERE YET\n\n> describe a tool above"}</pre></div>
            <h3 className="text-lg font-semibold">Your first tool is one sentence away</h3>
            <p className="mt-1 text-sm text-muted-foreground">Try a template above, or describe something only you would want.</p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{recent.map((a) => <AppCard key={a.id} app={a} />)}</div>
        )}
      </section>
    </AppShell>
  );
}
