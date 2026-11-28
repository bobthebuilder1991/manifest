import { useMemo, useState } from "react";
import { Search, Star } from "lucide-react";
import { useDeleteApp, useDuplicateApp, useListApps, useUpdateApp, type ManifestApp } from "@workspace/api-client-react";
import { AppShell, ErrorPanel, PageHeader } from "@/components/manifest/app-shell";
import { AppCard, AppCardSkeleton } from "@/components/manifest/app-card";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { errMsg, useInvalidateApps } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export default function LibraryPage() {
  const apps = useListApps();
  const [q, setQ] = useState("");
  const [favOnly, setFavOnly] = useState(false);
  const [busy, setBusy] = useState<{ id: string; kind: "favorite" | "duplicate" | "delete" } | null>(null);
  const [toDelete, setToDelete] = useState<ManifestApp | null>(null);
  const update = useUpdateApp();
  const dup = useDuplicateApp();
  const del = useDeleteApp();
  const invalidate = useInvalidateApps();
  const { toast } = useToast();

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return [...(apps.data ?? [])]
      .filter((a) => (!favOnly || a.favorite) && (!s || `${a.name} ${a.description} ${a.category}`.toLowerCase().includes(s)))
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt.localeCompare(a.updatedAt));
  }, [apps.data, q, favOnly]);

  const fail = (e: unknown) => toast({ title: "That did not work", description: errMsg(e), variant: "destructive" });
  const done = () => setBusy(null);

  return (
    <AppShell>
      <PageHeader eyebrow="Library" title="Everything you have made">Search, favorite, duplicate to experiment safely, or let go of what you no longer wear.</PageHeader>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, description or category" className="h-11 rounded-full bg-card pl-10" data-testid="input-search" />
        </div>
        <button type="button" onClick={() => setFavOnly((v) => !v)} className={cn("flex h-11 items-center gap-2 rounded-full border px-5 text-sm", favOnly ? "border-accent bg-accent text-accent-foreground" : "border-border bg-card")} data-testid="button-filter-favorites">
          <Star className={cn("h-4 w-4", favOnly && "fill-current")} /> Favorites
        </button>
      </div>

      {apps.isError ? <ErrorPanel message={errMsg(apps.error)} onRetry={() => apps.refetch()} /> : apps.isLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <AppCardSkeleton key={i} />)}</div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground" data-testid="status-empty">
          {apps.data?.length ? "No tools match that search." : "Your library is empty. Build something from the dashboard."}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((a) => (
            <AppCard
              key={a.id} app={a} busy={busy?.id === a.id ? busy.kind : null}
              onFavorite={() => { setBusy({ id: a.id, kind: "favorite" }); update.mutate({ id: a.id, data: { favorite: !a.favorite } }, { onSuccess: () => invalidate(a.id), onError: fail, onSettled: done }); }}
              onDuplicate={() => { setBusy({ id: a.id, kind: "duplicate" }); dup.mutate({ id: a.id }, { onSuccess: (n) => { invalidate(n.id); toast({ title: `Duplicated as ${n.name}` }); }, onError: fail, onSettled: done }); }}
              onDelete={() => setToDelete(a)}
            />
          ))}
        </div>
      )}

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {toDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>This removes the tool, its versions and its saved records. Shared links stop working. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (!toDelete) return; const id = toDelete.id; setBusy({ id, kind: "delete" }); del.mutate({ id }, { onSuccess: () => { invalidate(); toast({ title: "Deleted" }); }, onError: fail, onSettled: done }); }}
              data-testid="button-confirm-delete"
            >Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
