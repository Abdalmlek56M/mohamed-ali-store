import { evaluationLines } from "../cart/evaluation-rules.ts";
import type { CartLine } from "../cart/cart-rules.ts";
import { isEgyptMobile, normalizePhone } from "../requests/request-fields.ts";

/** Local comparison only. Never send the account name as an identity claim. */
export function couponContext(lines: CartLine[], rawPhone: string, username: string | null) {
  const phone = isEgyptMobile(rawPhone) ? normalizePhone(rawPhone) : null;
  const incomplete = !!rawPhone.trim() && phone === null;
  return { phone, incomplete, key: JSON.stringify([phone, incomplete, username, evaluationLines(lines)]) };
}

export function couponResult(code: string, answer: { discount: number; problem: string | null } | null) {
  if (!answer || answer.problem) return { applied: null, problem: answer?.problem ?? "Other" };
  return { applied: { code, discount: answer.discount }, problem: null };
}
