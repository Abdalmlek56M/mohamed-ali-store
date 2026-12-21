"use client";

import { useEffect, useRef, type MouseEvent, type SyntheticEvent } from "react";

/** Keeps a native modal `<dialog>` in sync with `open`; closes on Esc (native) and on a click on the backdrop. */
export function useModalDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return {
    ref,
    onClose: (event: SyntheticEvent<HTMLDialogElement>) => {
      // React bubbles the native close of an inner dialog to its enclosing drawer.
      if (event.target === event.currentTarget && open) onClose();
    },
    onClick: (event: MouseEvent<HTMLDialogElement>) => {
      if (event.target === event.currentTarget) onClose();
    }
  };
}
