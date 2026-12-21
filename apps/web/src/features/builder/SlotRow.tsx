"use client";

import { TriangleAlert, X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { QuantityStepper } from "@/components/ds/QuantityStepper";
import { cx } from "@/components/ds/variants";
import { BuildPartRow } from "./BuildPartRow";
import { partCeiling, pieceCount, type Severity } from "./builder-view-rules";
import { slotLimit, takesQuantity, takesSeveralParts } from "./slot-limits";
import { SlotIcon } from "./SlotIcon";

type Part = Schemas["BuilderPartView"];

interface SlotRowProps {
  priceOption: string;
  insideDrawer?: boolean;
  slot: string;
  name: string;
  /** The parts chosen in this slot. */
  held: Part[];
  /** The slot's options are showing (in the panel under it, or in the drawer on a phone). */
  open: boolean;
  /** Bring the row into view when it opens (after the visitor picks or opens a slot, not on page load). */
  follow: boolean;
  /** The worst problem this slot is part of. */
  severity: Severity | undefined;
  warrantyVisible: boolean;
  onToggle: (slot: string) => void;
  /** Empties a slot that holds one model. */
  onClear: (slot: string) => void;
  /** Takes one model out of a slot that holds several (storage). */
  onRemove: (code: string) => void;
  onQuantity: (slot: string, code: string, quantity: number) => void;
  /** The option picker, when it sits under this row. */
  children?: ReactNode;
}

/**
 * One slot of the build: its icon and name, a problem badge, what is chosen (a row per part, with a quantity stepper for memory and fans and a
 * remove button) and the Choose / Change button. The open slot has a blue frame and holds the picker under its parts.
 */
export function SlotRow({ priceOption, insideDrawer, slot, name, held, open, follow, severity, warrantyVisible, onToggle, onClear, onRemove, onQuantity, children }: SlotRowProps) {
  const t = useTranslations("builder.slots");
  const ti = useTranslations("builder.issues");
  const panelId = useId();
  const row = useRef<HTMLLIElement>(null);
  const several = takesSeveralParts(slot);
  const filled = held.length > 0;

  // Moving on to the next slot brings its row into view, but only when its heading is off screen.
  useEffect(() => {
    const el = row.current;
    if (!open || !follow || !el) return;
    const top = el.getBoundingClientRect().top;
    const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    if (top < margin || top > window.innerHeight - 120) el.scrollIntoView({ block: "start" });
  }, [open, follow]);

  const status = !filled ? (
    t("empty")
  ) : several ? (
    <>
      <bdi className="font-price tabular-nums">{pieceCount(held)}</bdi> / <bdi className="font-price tabular-nums">{slotLimit(slot).units}</bdi> {t("chosen")}
    </>
  ) : null;
  const action = open ? t("close") : !filled ? t("choose") : several && pieceCount(held) < slotLimit(slot).units ? t("add") : t("change");

  return (
    <li
      id={insideDrawer ? undefined : `builder-slot-${slot}`}
      ref={row}
      className={cx(
        "group/slot scroll-mt-24 overflow-hidden rounded-2xl border bg-surface transition-[border-color,box-shadow] duration-300 ease-standard motion-reduce:transition-none",
        insideDrawer && severity === "conflict" ? "border-danger/60" : open ? "border-primary shadow-md ring-4 ring-primary/15" : filled ? "border-primary/45 shadow-xs hover:border-primary hover:shadow-sm" : "border-border hover:border-border-strong hover:shadow-sm"
      )}
    >
      {insideDrawer && severity ? (
        <div className="bg-surface-2 px-3 py-2">
          <Badge tone={severity === "conflict" ? "danger" : "warning"} icon={TriangleAlert}>{ti(severity)}</Badge>
        </div>
      ) : null}
      {!insideDrawer ? <div className="flex flex-wrap items-center gap-2.5 p-3.5 sm:flex-nowrap sm:gap-3 sm:p-4">
        <span
          className={cx(
            "inline-flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors duration-200 ease-standard",
            filled ? "bg-primary-soft text-link" : "bg-surface-2 text-text-2 group-hover/slot:bg-primary-soft/60 group-hover/slot:text-link"
          )}
        >
          <SlotIcon slot={slot} className="size-5 transition-transform duration-200 group-hover/slot:scale-110" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="truncate text-h4 text-text">{name}</h3>
          {status ? <span className="text-small text-text-3">{status}</span> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {severity ? (
            <Badge tone={severity === "conflict" ? "danger" : "warning"} icon={TriangleAlert}>
              {ti(severity)}
            </Badge>
          ) : null}
          <Button variant={open ? "ghost" : "outline"} size="sm" aria-expanded={open} aria-controls={panelId} onClick={() => onToggle(slot)} className="min-h-[38px] rounded-xl px-3.5">
            <span className="sr-only">{name}: </span>
            {action}
          </Button>
        </div>
      </div> : null}
      {filled ? (
        <ul className="divide-y divide-border border-t border-border">
          {held.map((part) => (
            <li key={part.item.code} className="p-3 sm:p-4">
              <BuildPartRow
                part={part}
                priceOption={priceOption}
                warrantyVisible={warrantyVisible}
                controls={
                  takesQuantity(slot) && !several ? (
                    <QuantityStepper mobileTouch size="sm" value={part.quantity} max={partCeiling(part, held)} onChange={(value) => onQuantity(slot, part.item.code, value)} />
                  ) : undefined
                }
                actions={
                  <div className="flex items-center gap-1.5">
                    {!part.isAvailable && !open ? (
                      <Button type="button" variant="outline" size="sm" onClick={() => onToggle(slot)}>
                        {t("findAlternative")}
                      </Button>
                    ) : null}
                    <IconButton
                      icon={X}
                      size="md"
                      className="size-11"
                      tooltipAlign="end"
                      label={several ? t("removeModel", { model: part.item.modelName }) : t("remove", { slot: name })}
                      onClick={() => (several ? onRemove(part.item.code) : onClear(slot))}
                    />
                  </div>
                }
              />
            </li>
          ))}
        </ul>
      ) : null}
      <div id={panelId}>{open && children ? <div className="border-t border-border bg-surface-2 p-3 sm:p-4">{children}</div> : null}</div>
    </li>
  );
}
