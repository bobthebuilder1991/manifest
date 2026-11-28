import { useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { Show } from "@clerk/react";
import { Shuffle, Loader2 } from "lucide-react";
import { getGetSharedAppQueryKey, useGetSharedApp, useRemixApp, type RuntimeInput } from "@workspace/api-client-react";
import { Wordmark, Eyebrow } from "@/components/manifest/brand";
import { ErrorPanel } from "@/components/manifest/app-shell";
import { RuntimePlayer } from "@/components/manifest/runtime-player";
import { Button } from "@/components/ui/button";
import { apply, type Records } from "@/lib/runtime";
import { errMsg, useInvalidateApps } from "@/lib/api";

export default function Shared() {
  const { token = "" } = useParams<{ token: string }>();
  const shared = useGetSharedApp(token, { query: { enabled: !!token, queryKey: getGetSharedAppQueryKey(token), retry: false } });
  const remix = useRemixApp();
  const invalidate = useInvalidateApps();
  const [, setLocation] = useLocation();
  const [records, setRecords] = useState<Records>({});
  const [err, setErr] = useState<string | null>(null);

  const onAction = (input: RuntimeInput) => {
    if (!shared.data) return;
    try { setRecords((r) => apply(shared.data.spec, r, input, Date.now())); } catch (e) { setErr(errMsg(e)); }
  };

  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="border-b border-border"><div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-3.5"><Link href="/"><Wordmark /></Link><Eyebrow>Shared definition</Eyebrow></div></header>
      <main className="mx-auto max-w-[1240px] px-5 py-10">
        {shared.isError ? <ErrorPanel message={`${errMsg(shared.error)} The link may have been revoked.`} /> : shared.isLoading || !shared.data ? (
          <div className="grid gap-6 xl:grid-cols-2"><div className="aspect-[2/1] animate-pulse rounded-2xl bg-muted" /><div className="h-72 animate-pulse rounded-2xl bg-muted" /></div>
        ) : (
          <>
            <div className="rise mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <Eyebrow className="text-accent">{shared.data.spec.category} · v{shared.data.version}</Eyebrow>
                <h1 className="mt-2 text-[2.2rem] font-semibold" data-testid="text-shared-name">{shared.data.spec.name}</h1>
                <p className="mt-1 max-w-2xl text-muted-foreground">{shared.data.spec.description}</p>
              </div>
              <Show when="signed-in">
                <Button className="rounded-full" disabled={remix.isPending} onClick={() => { setErr(null); remix.mutate({ token }, { onSuccess: (a) => { invalidate(a.id); setLocation(`/studio/${a.id}`); }, onError: (e) => setErr(errMsg(e)) }); }} data-testid="button-remix">
                  {remix.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Shuffle className="mr-1.5 h-4 w-4" />}Remix into my library
                </Button>
              </Show>
              <Show when="signed-out">
                <Link href="/sign-in" className="inline-flex items-center rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground" data-testid="link-signin-remix">Sign in to remix</Link>
              </Show>
            </div>
            {err && <p className="mb-4 text-[13px] text-destructive">{err}</p>}
            <RuntimePlayer spec={shared.data.spec} records={records} onAction={onAction} modeTone="session" modeLabel="Preview only" modeDetail="Definition only. The owner's records are never shared, and what you try here is discarded when you leave." allowHardware={false} />
          </>
        )}
      </main>
    </div>
  );
}
