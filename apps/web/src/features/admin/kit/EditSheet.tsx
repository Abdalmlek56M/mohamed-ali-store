"use client";

import type { ReactNode } from "react";
import { Drawer } from "@/components/ds/Drawer";

/**
 * A record's form in a side sheet over its list (the list keeps its place and filters), with a title and a close button.
 */
export function EditSheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Drawer open={open} onClose={onClose} title={title} side="end" wide>
      <div className="flex flex-col gap-4">{children}</div>
    </Drawer>
  );
}
