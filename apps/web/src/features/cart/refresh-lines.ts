import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import type { CartLine } from "./cart-rules";
import { evaluationLines } from "./evaluation-rules";

/** Evaluate all lines together. Reading products separately misses changes in bundle eligibility. */
export function refreshLines(lines: CartLine[], options: Omit<Schemas["CartEvaluateRequest"], "lines"> = {}) {
  return required(unwrap(browserApi().POST("/api/v1/store/cart/evaluate", {
    body: { ...options, lines: evaluationLines(lines) }
  })));
}
