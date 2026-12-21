"use client";

import type { ReactNode } from "react";
import type { Schemas } from "@mas/api-client";
import { slotSeverities } from "./builder-view-rules";
import { SlotRow } from "./SlotRow";

export interface SlotInfo {
  slot: string;
  name: string;
}

interface SlotListProps {
  insideDrawer?: boolean;
  slots: SlotInfo[];
  evaluation: Schemas["BuilderEvaluation"];
  /** The slot whose options are open; `null` when none is. */
  openSlot: string | null;
  /** Scroll a slot that opens into view; off while the page has just opened its first empty slot by itself. */
  followOpen: boolean;
  warrantyVisible: boolean;
  onToggle: (slot: string) => void;
  onClear: (slot: string) => void;
  onRemove: (code: string) => void;
  onQuantity: (slot: string, code: string, quantity: number) => void;
  /** The option picker of the open slot, shown under its row; `null` while the picker lives in a drawer. */
  picker: ReactNode;
}

/** The builder's slots in the API's order, one row each. */
export function SlotList({ insideDrawer, slots, evaluation, openSlot, followOpen, warrantyVisible, onToggle, onClear, onRemove, onQuantity, picker }: SlotListProps) {
  const severities = slotSeverities(evaluation.issues);

  return (
    <ul className="flex flex-col gap-3">
      {slots.map((entry) => (
        <SlotRow
          key={entry.slot}
          priceOption={evaluation.priceOption}
          insideDrawer={insideDrawer}
          slot={entry.slot}
          name={entry.name}
          held={evaluation.parts.filter((part) => part.slot === entry.slot)}
          open={entry.slot === openSlot}
          follow={followOpen}
          severity={severities.get(entry.slot)}
          warrantyVisible={warrantyVisible}
          onToggle={onToggle}
          onClear={onClear}
          onRemove={onRemove}
          onQuantity={onQuantity}
        >
          {picker}
        </SlotRow>
      ))}
    </ul>
  );
}
