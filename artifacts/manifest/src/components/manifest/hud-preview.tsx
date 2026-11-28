import { cn } from "@/lib/utils";

type Props = {
  text: string;
  caption?: string;
  badge?: string;
  className?: string;
  footer?: React.ReactNode;
  testId?: string;
};

/** Browser-rendered approximation of a 576x288 G2 display. Not hardware, not the official simulator. */
export function HudPreview({ text, caption = "Browser preview", badge, className, footer, testId }: Props) {
  return (
    <figure className={cn("w-full", className)}>
      <div className="mb-2 flex items-center justify-between gap-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#83F6A3]" />
          {caption}
        </span>
        <span>576 x 288 / G2</span>
      </div>
      <div className="relative rounded-[18px] bg-[hsl(226_30%_12%)] p-2.5 shadow-[0_18px_40px_-20px_hsl(226_40%_15%/0.6)]">
        <div
          className="hud-screen hud-scan relative mx-auto aspect-[2/1] w-full max-w-[576px] overflow-hidden rounded-[10px] border border-[#1b3a25]"
          data-testid={testId ?? "hud-preview"}
        >
          <pre className="hud-text absolute inset-0 m-0 overflow-hidden p-[4.5%]">{text}</pre>
          {badge && (
            <span className="absolute right-2 top-2 rounded border border-[#697C76] px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-widest text-[#83F6A3]/80">
              {badge}
            </span>
          )}
        </div>
      </div>
      <figcaption className="mt-2 text-[11.5px] leading-snug text-muted-foreground">
        {footer ?? "Approximation drawn in your browser. Not the glasses, not the official simulator."}
      </figcaption>
    </figure>
  );
}
