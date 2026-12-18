"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { addLine, itemCount, removeLine, setLineQuantity, subtotal, type CartLine, type PriceOption } from "./cart-rules";
import { useRouter, usePathname } from "@/i18n/navigation";
import { useStoreChanges } from "@/lib/use-store-changes";
import { needsStoreRender, storeRefreshDelayMs } from "@/lib/store-change-rules";
import { reconcile } from "./cart-rules";
import { cartStore } from "./cart-store";
import { refreshLines } from "./refresh-lines";

interface CartApi {
  lines: CartLine[];
  count: number;
  subtotal: number;
  isOpen: boolean;
  /** Set when the last refresh dropped lines that sold out or no longer exist. */
  removedNotice: boolean;
  /** Set when the last refresh updated a line's live price or clamped quantity to remaining stock. */
  updatedNotice: boolean;
  /** Model name of the item just added (drives the toast); null when no toast is showing. */
  addedModel: string | null;
  add: (line: CartLine) => void;
  remove: (code: string, priceOption: PriceOption) => void;
  setQuantity: (code: string, priceOption: PriceOption, quantity: number) => void;
  clear: () => void;
  /** Re-reads every line from the API, dropping sold-out ones; resolves with how many were dropped. */
  refresh: () => Promise<number>;
  open: () => void;
  close: () => void;
  dismissToast: () => void;
}

const CartContext = createContext<CartApi | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const lines = useSyncExternalStore(cartStore.subscribe, cartStore.getSnapshot, cartStore.getServerSnapshot);
  const [isOpen, setIsOpen] = useState(false);
  const [removedNotice, setRemovedNotice] = useState(false);
  const [updatedNotice, setUpdatedNotice] = useState(false);
  const [addedModel, setAddedModel] = useState<string | null>(null);

  const router = useRouter();
  const path = usePathname();
  const inFlight = useRef<Promise<number> | null>(null);
  const queued = useRef(false);
  const refresh = useCallback(() => {
    if (inFlight.current) {
      queued.current = true;
      return inFlight.current;
    }
    async function update() {
      let dropped = 0;
      let adjusted = 0;
      do {
        queued.current = false;
        const fresh = await refreshLines(cartStore.getSnapshot());
        if (queued.current) continue;
        // An edit or a successful checkout may have happened while the network request was pending.
        const latest = cartStore.getSnapshot();
        const result = reconcile(latest, fresh);
        if (JSON.stringify(latest) !== JSON.stringify(result.lines)) cartStore.replace(result.lines);
        dropped += result.removed;
        adjusted += result.priceChanged + result.quantityAdjusted;
      } while (queued.current);
      if (dropped > 0) setRemovedNotice(true);
      if (adjusted > 0) setUpdatedNotice(true);
      return dropped;
    }
    inFlight.current = update().finally(() => { inFlight.current = null; });
    return inFlight.current;
  }, []);

  const lastRenderRefresh = useRef(0);
  const renderRefreshTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    window.clearTimeout(renderRefreshTimer.current);
  }, []);

  useStoreChanges((areas) => {
    if (areas.has("catalog") && lines.length && (isOpen || path === "/cart" || path === "/checkout")) void refresh();
    if (!needsStoreRender(path, areas)) return;
    const now = Date.now();
    const delay = storeRefreshDelayMs(lastRenderRefresh.current, now, Math.random());
    if (delay === 0) {
      window.clearTimeout(renderRefreshTimer.current);
      renderRefreshTimer.current = undefined;
      lastRenderRefresh.current = now;
      router.refresh();
      return;
    }
    if (renderRefreshTimer.current !== undefined) return;
    renderRefreshTimer.current = window.setTimeout(() => {
      renderRefreshTimer.current = undefined;
      if (document.hidden) return;
      lastRenderRefresh.current = Date.now();
      router.refresh();
    }, delay);
  });

  const open = useCallback(() => {
    setIsOpen(true);
    setRemovedNotice(false);
    setUpdatedNotice(false);
    setAddedModel(null);
    void refresh();
  }, [refresh]);

  const api = useMemo<CartApi>(
    () => ({
      lines,
      count: itemCount(lines),
      subtotal: subtotal(lines),
      isOpen,
      removedNotice,
      updatedNotice,
      addedModel,
      add: (line) => {
        setRemovedNotice(false);
        setUpdatedNotice(false);
        cartStore.replace(addLine(cartStore.getSnapshot(), line));
        setAddedModel(line.modelName);
      },
      remove: (code, priceOption) => {
        setUpdatedNotice(false);
        cartStore.replace(removeLine(cartStore.getSnapshot(), code, priceOption));
      },
      setQuantity: (code, priceOption, quantity) => {
        setUpdatedNotice(false);
        cartStore.replace(setLineQuantity(cartStore.getSnapshot(), code, priceOption, quantity));
      },
      clear: () => {
        setRemovedNotice(false);
        setUpdatedNotice(false);
        cartStore.replace([]);
      },
      refresh,
      open,
      close: () => setIsOpen(false),
      dismissToast: () => setAddedModel(null)
    }),
    [lines, isOpen, removedNotice, updatedNotice, addedModel, open, refresh]
  );

  return <CartContext value={api}>{children}</CartContext>;
}

export function useCart(): CartApi {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside <CartProvider>.");
  return context;
}
