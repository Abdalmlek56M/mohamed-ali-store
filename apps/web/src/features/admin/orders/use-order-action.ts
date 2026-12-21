"use client";

import { isConflict } from "@/lib/api/conflict";
import { useSubmit } from "../kit/use-submit";
import type { Order } from "./orders-api";

/** What every order action component receives: the order, how to take its new state, and what to do when it changed meanwhile. */
export interface OrderActionProps {
  order: Order;
  onUpdated: (order: Order) => void;
  onStale: () => void;
}

/** A save that returns the updated order: `apply` puts it on screen (unhandled conflicts reload the order first); `run` adds the form's busy/error handling. */
export function useOrderAction({ onUpdated, onStale }: Pick<OrderActionProps, "onUpdated" | "onStale">) {
  const submit = useSubmit();
  const apply = async (action: () => Promise<Order>, handleConflict?: (error: unknown) => boolean) => {
    try {
      onUpdated(await action());
    } catch (error) {
      if (isConflict(error) && !handleConflict?.(error)) onStale();
      throw error;
    }
  };
  const run = (action: () => Promise<Order>, success: string, handleConflict?: (error: unknown) => boolean) =>
    submit.run(() => apply(action, handleConflict), success);
  return { submit, run, apply };
}
