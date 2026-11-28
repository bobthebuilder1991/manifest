import { Link } from "wouter";
import { Star, Copy, Trash2, Rocket, Loader2 } from "lucide-react";
import type { ManifestApp } from "@workspace/api-client-react";
import { render } from "@/lib/runtime";
import { relTime } from "@/lib/api";
import { cn } from "@/lib/utils";

type Props = {
  app: ManifestApp;
  onFavorite?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  busy?: "favorite" | "duplicate" | "delete" | null;
};

export function AppCard({ app, onFavorite, onDuplicate, onDelete, busy }: Props) {
  const firstScreen = app.spec?.screens?.[0]?.id;
  const hud = firstScreen ? render(app.spec, app.records ?? {}, firstScreen, Date.now()) : "NO SCREENS";
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-2xl border border-card-border bg-card transition-transform duration-300 hover:-translate-y-0.5" data-testid={`card-app-${app.id}`}>
      <Link href={`/studio/${app.id}`} className="block p-3 pb-0" data-testid={`link-open-${app.id}`}>
        <div className="hud-screen hud-scan relative aspect-[2/1] overflow-hidden rounded-xl">
          <pre className="hud-text absolute inset-0 m-0 p-[5%] !text-[clamp(6px,3.1cqw,12px)]">{hud}</pre>
        </div>
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <Link href={`/studio/${app.id}`} className="min-w-0">
            <h3 className="truncate text-[17px] font-semibold" data-testid={`text-app-name-${app.id}`}>{app.name}</h3>
          </Link>
          <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 font-mono text-[10.5px] text-secondary-foreground">v{app.version}</span>
        </div>
        <p className="mt-1 line-clamp-2 text-[13.5px] leading-snug text-muted-foreground">{app.description}</p>
        <div className="mt-auto flex items-center gap-1 pt-4">
          <span className="mr-auto font-mono text-[11px] text-muted-foreground">{app.category} · {relTime(app.updatedAt)}</span>
          {onFavorite && (
            <IconBtn label={app.favorite ? "Unfavorite" : "Favorite"} onClick={onFavorite} testId={`button-favorite-${app.id}`} loading={busy === "favorite"}>
              <Star className={cn("h-4 w-4", app.favorite && "fill-accent text-accent")} />
            </IconBtn>
          )}
          {onDuplicate && (
            <IconBtn label="Duplicate" onClick={onDuplicate} testId={`button-duplicate-${app.id}`} loading={busy === "duplicate"}>
              <Copy className="h-4 w-4" />
            </IconBtn>
          )}
          <Link href={`/publish/${app.id}`} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" title="Publish" data-testid={`link-publish-${app.id}`}>
            <Rocket className="h-4 w-4" />
          </Link>
          {onDelete && (
            <IconBtn label="Delete" onClick={onDelete} testId={`button-delete-${app.id}`} loading={busy === "delete"} danger>
              <Trash2 className="h-4 w-4" />
            </IconBtn>
          )}
        </div>
      </div>
    </div>
  );
}

function IconBtn({ children, label, onClick, testId, loading, danger }: { children: React.ReactNode; label: string; onClick: () => void; testId: string; loading?: boolean; danger?: boolean }) {
  return (
    <button
      type="button" onClick={onClick} title={label} disabled={loading}
      className={cn("rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted", danger ? "hover:text-destructive" : "hover:text-foreground")}
      data-testid={testId}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : children}
    </button>
  );
}

export function AppCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-card-border bg-card p-3">
      <div className="aspect-[2/1] animate-pulse rounded-xl bg-muted" />
      <div className="mt-4 h-4 w-2/3 animate-pulse rounded bg-muted" />
      <div className="mt-2 h-3 w-full animate-pulse rounded bg-muted" />
      <div className="mt-6 h-3 w-1/3 animate-pulse rounded bg-muted" />
    </div>
  );
}
