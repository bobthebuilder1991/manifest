import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("h-8 w-8", className)} aria-hidden>
      <rect x="1" y="1" width="38" height="38" rx="11" fill="#0B1010" />
      <path d="M8 25V15.5c0-1.4 1.6-2.1 2.6-1.2L20 22l9.4-7.7c1-.9 2.6-.2 2.6 1.2V25M20 25.5v3" fill="none" stroke="#83F6A3" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="20" cy="32" r="2.2" fill="#83F6A3" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="font-display text-[1.35rem] font-semibold tracking-tight">manifest</span>
    </span>
  );
}

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground", className)}>{children}</div>
  );
}

export function StatusDot({ tone }: { tone: "ok" | "warn" | "off" | "bad" }) {
  const c = { ok: "bg-emerald-600", warn: "bg-amber-500", off: "bg-muted-foreground/40", bad: "bg-destructive" }[tone];
  return <span className={cn("inline-block h-2 w-2 rounded-full", c)} />;
}

export function toneFor(status: string): "ok" | "warn" | "off" | "bad" {
  const s = status.toLowerCase();
  if (/(not[ _-]?verified|unverified|unavailable|not[ _-]?configured|missing|disabled|none|planned|roadmap|pending|binding|setup)/.test(s)) return "warn";
  if (/(error|fail|blocked|down)/.test(s)) return "bad";
  if (/(ok|ready|pass|connected|configured|available|active|enabled|authorized|live|verified)/.test(s)) return "ok";
  return "off";
}
