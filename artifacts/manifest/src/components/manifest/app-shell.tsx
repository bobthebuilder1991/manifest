import { Link, useLocation } from "wouter";
import { UserButton, useClerk, useUser } from "@clerk/react";
import { LayoutGrid, Library, Plug, Settings2, LogOut, Plus } from "lucide-react";
import { Wordmark } from "./brand";
import { basePath } from "@/lib/api";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGrid },
  { href: "/library", label: "Library", icon: Library },
  { href: "/integrations", label: "Integrations", icon: Plug },
  { href: "/settings", label: "Settings", icon: Settings2 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const [loc] = useLocation();
  const { signOut } = useClerk();
  const { user } = useUser();
  const active = (href: string) => loc === href || (href === "/library" && (loc.startsWith("/studio") || loc.startsWith("/publish")));

  return (
    <div className="min-h-[100dvh] bg-background md:grid md:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-[100dvh] flex-col border-r border-sidebar-border bg-sidebar px-4 py-5 md:flex">
        <Link href="/dashboard" className="px-2" data-testid="link-home"><Wordmark /></Link>
        <p className="mt-3 px-2 text-[12px] leading-snug text-muted-foreground">Imagine it. Speak it. Wear it. Share it.</p>
        <Link
          href="/dashboard#create"
          className="mt-6 flex items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:opacity-90"
          data-testid="link-new-app"
        >
          <Plus className="h-4 w-4" /> New tool
        </Link>
        <nav className="mt-6 flex flex-col gap-0.5">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] transition-colors",
                active(href) ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60",
              )}
              data-testid={`link-nav-${label.toLowerCase()}`}
            >
              <Icon className={cn("h-4 w-4", active(href) && "text-accent")} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto rounded-xl border border-sidebar-border bg-card/60 p-3">
          <div className="flex items-center gap-3">
            <UserButton />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium" data-testid="text-user-name">
                {user?.firstName || user?.primaryEmailAddress?.emailAddress || "Signed in"}
              </div>
              <div className="truncate text-[11px] text-muted-foreground">Even G2 + R1</div>
            </div>
            <button
              type="button"
              onClick={() => signOut({ redirectUrl: basePath || "/" })}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
              title="Sign out"
              data-testid="button-sign-out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur md:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Link href="/dashboard"><Wordmark /></Link>
          <div className="flex items-center gap-2">
            <UserButton />
            <button type="button" onClick={() => signOut({ redirectUrl: basePath || "/" })} className="rounded-md p-2 text-muted-foreground" data-testid="button-sign-out-mobile">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2">
          {NAV.map(({ href, label }) => (
            <Link key={href} href={href} className={cn("whitespace-nowrap rounded-full px-3 py-1.5 text-[13px]", active(href) ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
              {label}
            </Link>
          ))}
        </nav>
      </header>

      <main className="min-w-0 px-4 pb-16 pt-6 sm:px-8 md:pt-10 lg:px-12">
        <div className="mx-auto max-w-[1240px]">{children}</div>
      </main>
    </div>
  );
}

export function PageHeader({ eyebrow, title, children, actions }: { eyebrow?: string; title: React.ReactNode; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="rise mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        {eyebrow && <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-accent">{eyebrow}</div>}
        <h1 className="text-[2.1rem] font-semibold leading-[1.05] sm:text-[2.6rem]">{title}</h1>
        {children && <div className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm" role="alert" data-testid="status-error">
      <div className="font-medium text-destructive">Could not load this</div>
      <div className="mt-1 text-muted-foreground">{message}</div>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-3 rounded-full border border-border bg-card px-3 py-1 text-[13px] hover:bg-muted" data-testid="button-retry">
          Try again
        </button>
      )}
    </div>
  );
}
