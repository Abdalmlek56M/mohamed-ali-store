"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Dialog } from "./Dialog";
import { Drawer } from "./Drawer";

const WIDE_QUERY = "(min-width: 768px)";

const subscribe = (notify: () => void) => {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  footer?: ReactNode;
  children?: ReactNode;
}

/** A form panel: a centred `Dialog` from `md` up and a full-width `Drawer` on phones. */
export function Sheet({ open, onClose, title, footer, children }: SheetProps) {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE_QUERY).matches, () => true);
  return wide ? (
    <Dialog open={open} onClose={onClose} title={title} size="lg" footer={footer}>
      {children}
    </Dialog>
  ) : (
    <Drawer open={open} onClose={onClose} title={title} footer={footer}>
      {children}
    </Drawer>
  );
}
