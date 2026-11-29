import { useMemo } from "react";
import { visualFromText, type HudVisual } from "@workspace/manifest-runtime";
import { cn } from "@/lib/utils";

type Props = {
  text: string;
  caption?: string;
  badge?: string;
  className?: string;
  footer?: React.ReactNode;
  testId?: string;
  visual?: HudVisual;
};

/** Browser-rendered approximation of a 576x288 G2 display. Draws the same SVG scene the glasses rasterize; not hardware, not the official simulator. */
export function HudPreview({ text, caption = "Browser preview", badge, className, footer, testId, visual }: Props) {
  const scene = useMemo(() => visual ?? visualFromText(text), [visual, text]);
  const src = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(scene.svg)}`, [scene.svg]);
  return (
    <figure className={cn("w-full", className)}>
      <div className="mb-2 flex items-center justify-between gap-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#83F6A3]" />
          {caption}
        </span>
        <span>576 x 288 / G2</span>
      </div>
      <div className="relative rounded-[18px] border border-[#1e332a] bg-[#0B1010] p-2">
        <div
          className="relative mx-auto aspect-[2/1] w-full max-w-[576px] overflow-hidden rounded-[10px] border border-[#1b3a25] bg-black"
          data-testid={testId ?? "hud-preview"}
          data-hud-layout={scene.layout}
          data-hud-key={scene.key}
        >
          <img src={src} alt={scene.description || "Empty display"} className="absolute inset-0 h-full w-full select-none" draggable={false} />
          {badge && (
            <span className="absolute right-2 top-2 rounded border border-[#697C76] bg-black/70 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-widest text-[#83F6A3]/80">
              {badge}
            </span>
          )}
        </div>
      </div>
      <figcaption className="mt-2 text-[11.5px] leading-snug text-muted-foreground">
        {footer ?? (visual
          ? "Browser approximation of the scene sent to the glasses as image tiles. Device fonts, green levels and latency differ."
          : "Text-only approximation drawn in your browser. Not the glasses, not the official simulator.")}
      </figcaption>
    </figure>
  );
}
