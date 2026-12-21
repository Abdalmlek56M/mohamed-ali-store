import { ApiError, unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import type { CouponProblemKey } from "@/lib/coupon-problem";
import { badRequestOutcome } from "./checkout-errors";

export type OrderOutcome =
  | { status: "placed"; order: Schemas["CustomerOrderView"] }
  /** 400 / 422 / 429: the server's field or business-rule messages (shown clearly). */
  | { status: "invalid"; messages: string[] }
  /** 400: the coupon was refused at order time. */
  | { status: "coupon"; problem: CouponProblemKey }
  /** 409: an item in the cart is gone, sold out, or changed. */
  | { status: "gone"; detail?: string }
  /** 401: guest checkout is off and nobody is signed in. */
  | { status: "signIn" }
  | { status: "review" }
  | { status: "attemptConflict" }
  | { status: "failed" };

/** Sends the order and says what happened; it never throws. */
export async function submitOrder(request: Schemas["CheckoutRequest"]): Promise<OrderOutcome> {
  try {
    return { status: "placed", order: await required(unwrap(browserApi().POST("/api/v1/orders", { body: request }))) };
  } catch (error) {
    if (!(error instanceof ApiError)) return { status: "failed" };
    const detail = error.problem.detail ?? error.problem.title ?? undefined;
    if (error.status === 401) return { status: "signIn" };
    const code = "code" in error.problem ? error.problem.code : undefined;
    if (error.status === 409 && code === "IDEMPOTENCY_KEY_CONFLICT") return { status: "attemptConflict" };
    if (code === "PRICE_CHANGED" || code === "BUNDLE_CONDITION_LOST" || code === "WITH_BOARD_CONDITION_LOST") return { status: "review" };
    if (error.status === 409) return { status: "gone", detail };
    if (error.status === 400 || error.status === 422) {
      return badRequestOutcome(error.fieldErrors, detail);
    }
    if (error.status === 429) {
      return { status: "invalid", messages: [detail ?? "Too many requests. Please wait a minute and try again."] };
    }
    return { status: "failed" };
  }
}
