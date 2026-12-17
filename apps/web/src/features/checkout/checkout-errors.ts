import { couponProblemFromFields, type CouponProblemKey } from "../../lib/coupon-problem.ts";

export type BadRequestOutcome =
  /** The coupon was refused at order time: show its sentence, not the server's code. */
  | { status: "coupon"; problem: CouponProblemKey }
  /** The server's field or business-rule messages (shown clearly to the customer). */
  | { status: "invalid"; messages: string[] }
  | { status: "failed" };

/** Translates known server ProblemDetails messages into clear Arabic/English sentences so checkout never feels mysterious. */
export function humanizeCheckoutDetail(raw: string, locale: string): string {
  const detail = raw.trim();
  const lower = detail.toLowerCase();
  const isAr = locale === "ar";

  if (lower.includes("listed twice")) {
    return isAr
      ? "توجد قطعة مكررة في السلة — يرجى إزالة التكرار من السلة ثم إعادة المحاولة."
      : "A part is listed twice in your cart — please remove the duplicate entry and try again.";
  }
  if (lower.includes("processor and a motherboard") || lower.includes("in-build price") || lower.includes("full build")) {
    return isAr
      ? "إحدى القطع في السلة بسعر التجميعة الكاملة، وهذا السعر يتطلب وجود معالج ولوحة أم في نفس الطلب. عدّل خيار الشراء من السلة أو أضف باقي التجميعة."
      : "An item in your cart uses the full-build price, which requires a processor and motherboard in the same order. Change it to standalone or add the build parts.";
  }
  if (lower.includes("price option is not offered") || lower.includes("price option must be")) {
    return isAr
      ? "خيار الشراء المختار غير متاح لهذه القطعة حالياً — يرجى تحديث السلة."
      : "The selected purchase option is no longer offered for an item — please refresh your cart.";
  }
  if (lower.includes("minimum order")) {
    return isAr
      ? "إجمالي الطلب أقل من الحد الأدنى المسموح به للطلب."
      : detail;
  }
  if (lower.includes("payment method is not available")) {
    return isAr
      ? "طريقة الدفع المختارة غير متاحة حالياً — يرجى اختيار طريقة أخرى."
      : "The selected payment method is currently unavailable — please choose another method.";
  }
  if (lower.includes("pickup from the store is not available")) {
    return isAr
      ? "الاستلام من المحل غير متاح حالياً — يرجى اختيار التوصيل."
      : "Store pickup is currently unavailable — please choose delivery.";
  }
  if (lower.includes("only ") && lower.includes(" are available")) {
    return isAr
      ? "الكمية المطلوبة من إحدى القطع أكبر من المتاح في المخزون حالياً — يرجى مراجعة الكميات في السلة."
      : "The requested quantity for one of the items exceeds available stock — please review your cart quantities.";
  }
  if (lower.includes("no longer available") || lower.includes("out of stock")) {
    return isAr
      ? "إحدى القطع في السلة لم تعد متوفرة حالياً — يرجى مراجعة السلة."
      : "One of the items in your cart is no longer available — please review your cart.";
  }
  if (lower.includes("terms policy is not published")) {
    return isAr
      ? "تقديم الطلبات متوقف مؤقتاً للصيانة — يرجى المحاولة بعد قليل."
      : "Ordering is temporarily unavailable — please try again shortly.";
  }
  if (lower.includes("too many") || lower.includes("rate limit")) {
    return isAr
      ? "تم إرسال محاولات كثيرة خلال وقت قصير — انتظر دقيقة وحاول مرة أخرى."
      : "Too many attempts in a short time — please wait a minute and try again.";
  }
  return detail;
}

/** What a 400 from checkout means, from its field errors or ProblemDetails detail. */
export function badRequestOutcome(
  fieldErrors: Readonly<Record<string, readonly string[]>>,
  detail?: string | null
): BadRequestOutcome {
  const problem = couponProblemFromFields(fieldErrors);
  if (problem) return { status: "coupon", problem };
  const messages = Object.values(fieldErrors).flat();
  if (messages.length > 0) return { status: "invalid", messages };
  const cleanDetail = detail?.trim();
  if (cleanDetail) return { status: "invalid", messages: [cleanDetail] };
  return { status: "failed" };
}
