"use client";

import { useEffect, useRef, useState } from "react";
import { VIEWPORT_WIDTHS, type PreviewViewport } from "./customizer-rules";

/** Scale the rendered document, leaving the breakpoints inside the frame intact. */
export function PreviewFrame({ viewport, href, title }: { viewport: PreviewViewport; href: string; title: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [{ space, height }, setSpace] = useState({ space: 0, height: 720 });
  const width = VIEWPORT_WIDTHS[viewport];
  const scale = space ? Math.min(1, space / width) : 1;
  useEffect(() => {
    const target = container.current;
    if (!target) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSpace({ space: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="bg-surface-3/60 p-3">
      <div className="mb-2 text-center font-price text-caption text-text-2" dir="ltr">{width} px · {Math.round(100 * scale)}%</div>
      <div ref={container} className="h-[clamp(320px,calc(100dvh-16rem),720px)] w-full overflow-hidden">
        <div dir="ltr" className="relative mx-auto h-full overflow-hidden rounded-xl bg-surface shadow-sm ring-1 ring-border" style={{ width: width * scale }}>
          {space > 0 && <iframe key={href} src={href} title={title} className="absolute start-0 top-0 origin-top-left max-w-none border-0 bg-surface"
            style={{ width, height: Math.ceil(height / scale), transform: `scale(${scale})` }} />}
        </div>
      </div>
    </div>
  );
}
