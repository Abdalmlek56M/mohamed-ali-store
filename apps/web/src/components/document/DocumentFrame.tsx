"use client";

import { useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ds/Button";
import { CopyImageButton } from "./CopyImageButton";
import { ScaledPaper } from "./ScaledPaper";

interface DocumentFrameProps {
  /** The paper's design width in pixels: it is laid out at this width and scaled down to fit a narrower screen, so it looks the same everywhere. */
  width: number;
  fileKind: string;
  fileLabel: string;
  /** What starts the toolbar: a way back, or the document's name. */
  leading?: ReactNode;
  /** Buttons next to "copy as image" (print / save PDF). */
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * A printed-style document on screen: the paper keeps one fixed layout (it is also what the PNG is made from), is scaled to the screen's
 * width, centred when there is room, and the toolbar above it offers the picture and the PDF. In print the scale is dropped (see `data-document-*` in the CSS).
 */
export function DocumentFrame({ width, fileKind, fileLabel, leading, actions, children }: DocumentFrameProps) {
  const [zoom, setZoom] = useState(false);
  const t = useTranslations("documentImage");
  const paper = useRef<HTMLDivElement>(null);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-3 shadow-soft print:hidden">
        {leading ? <div className={fileKind === "invoice" ? "hidden lg:block" : "min-w-0"}>{leading}</div> : null}
        <div className="ms-auto flex flex-wrap items-center justify-end gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
          <CopyImageButton target={paper} width={width} fileKind={fileKind} fileLabel={fileLabel} />
          {actions}
        </div>
      </div>
      <Button className="min-h-11 lg:hidden print:hidden" variant="outline" iconStart={zoom ? ZoomOut : ZoomIn} onClick={() => setZoom(!zoom)}>
        {zoom ? t("fit") : t("zoom")}
      </Button>
      <div className="w-full overflow-auto print:overflow-visible">
        <div style={{ minWidth: zoom ? width : undefined }} className="print:min-w-0!">
          <ScaledPaper width={width} paperRef={paper}>{children}</ScaledPaper>
        </div>
      </div>
    </div>
  );
}
