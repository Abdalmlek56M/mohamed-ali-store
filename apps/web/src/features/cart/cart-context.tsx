"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { addLine, itemCount, removeLine, setLineQuantity, subtotal, type CartLine, type PriceOption } from "./cart-rules";
import { useRouter, usePathname } from "@/i18n/navigation";
import { useStoreChanges } from "@/lib/use-store-changes";
import { needsStoreRender, storeRefreshDelayMs } from "@/lib/store-change-rules";
import { additionNotice, cartNotice, type CartNotice } from "./cart-notice-rules";
import { reviewedLines } from "./evaluation-rules";
import { cartStore } from "./cart-store";
import { refreshLines } from "./refresh-lines";

interface CartApi {
  lines: CartLine[];
  count: number;
  subtotal: number;
  isOpen: boolean;
  notice: CartNotice | null;
  /** Model name of the item just added (drives the toast); null when no toast is showing. */
  addedModel: string | null;
  add: (line: CartLine) => void;
  addBuild: (parts: CartLine[]) => void;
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
  const [review, setReview] = useState<{ lines: CartLine[]; notice: CartNotice } | null>(null);
  const [addedModel, setAddedModel] = useState<string | null>(null);

  const router = useRouter();
  const path = usePathname();
  // The local cart enforces known limits before the server gets to see the request.
  const pendingAddition = useRef<{ lines: CartLine[]; requested: CartLine[] } | null>(null);
  const inFlight = useRef<Promise<number> | null>(null);
  const queued = useRef(false);
  const refresh = useCallback(() => {
    if (inFlight.current) {
      queued.current = true;
      return inFlight.current;
    }
    async function update() {
      let dropped = 0;
      do {
        queued.current = false;
        const snapshot = cartStore.getSnapshot();
        if (!snapshot.length) break;
        try {
          const view = await refreshLines(snapshot);
          if (snapshot !== cartStore.getSnapshot()) queued.current = true;
          if (queued.current) continue;
          const next = reviewedLines(view.lines);
          const requested = pendingAddition.current?.lines === snapshot ? pendingAddition.current.requested : snapshot;
          pendingAddition.current = null;
          const changes = cartNotice(requested, view);
          const same = JSON.stringify(snapshot) === JSON.stringify(next);
          if (!same) cartStore.replace(next);
          dropped += view.removedLines.length;
          if (changes) setReview({ lines: same ? snapshot : next, notice: changes });
        } catch {
          // A failed read must never empty the cart. Checkout rechecks before placing an order.
        }
      } while (queued.current);
      return dropped;
    }
    inFlight.current = update().finally(() => { inFlight.current = null; });
    return inFlight.current;
  }, []);

  const lastRenderRefresh = useRef(0);
  const renderRefreshTimer = useRef<number | undefined>(undefined);

  const deferredRefresh = useRef(false);
  useEffect(() => {
    function resume() {
      if (document.hidden || !deferredRefresh.current) return;
      deferredRefresh.current = false;
      lastRenderRefresh.current = Date.now();
      router.refresh();
    }
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [router]);
  useEffect(() => () => window.clearTimeout(renderRefreshTimer.current), []);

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
      if (document.hidden) {
        deferredRefresh.current = true;
        return;
      }
      lastRenderRefresh.current = Date.now();
      router.refresh();
    }, delay);
  });

  const open = useCallback(() => {
    setIsOpen(true);
    setAddedModel(null);
    void refresh();
  }, [refresh]);

  const addParts = useCallback((parts: CartLine[]) => {
    const before = cartStore.getSnapshot();
    const next = parts.reduce(addLine, before);
    const requested = [...before, ...parts];
    const notice = additionNotice(requested, next);
    pendingAddition.current = notice ? { lines: next, requested } : null;
    if (notice) setReview({ lines: next, notice });
    cartStore.replace(next);
  }, []);

  const api = useMemo<CartApi>(
    () => ({
      lines,
      count: itemCount(lines),
      subtotal: subtotal(lines),
      isOpen,
      notice: review?.lines === lines ? review.notice : null,
      addedModel,
      add: (line) => {
        addParts([line]);
        void refresh();
        setAddedModel(line.modelName);
      },
      addBuild: (parts) => {
        if (!parts.length) return;
        // One storage write, one eligibility check. Intermediate carts can lack the CPU or board.
        addParts(parts);
        open();
      },
      remove: (code, priceOption) => {
        const remaining = removeLine(cartStore.getSnapshot(), code, priceOption);
        cartStore.replace(remaining);
        void refresh();
      },
      setQuantity: (code, priceOption, quantity) => {
        cartStore.replace(setLineQuantity(cartStore.getSnapshot(), code, priceOption, quantity));
        void refresh();
      },
      clear: () => {
        cartStore.replace([]);
      },
      refresh,
      open,
      close: () => setIsOpen(false),
      dismissToast: () => setAddedModel(null)
    }),
    [lines, isOpen, review, addedModel, open, refresh, addParts]
  );

  return <CartContext value={api}>{children}</CartContext>;
}

export function useCart(): CartApi {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside <CartProvider>.");
  return context;
}
