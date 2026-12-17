"use client";

import { ShoppingCart, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import type { Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { Skeleton } from "@/components/ds/Skeleton";
import { useSession } from "@/features/auth/use-session";
import { itemCount } from "@/features/cart/cart-rules";
import { Link } from "@/i18n/navigation";
import type { CheckoutSettings, PaymentMethods } from "@/lib/storefront";
import { FIELD_ORDER, joinFieldNames, type FieldKey } from "./checkout-request";
import { humanizeCheckoutDetail } from "./checkout-errors";
import { CheckoutSummary } from "./CheckoutSummary";
import { CustomerSection } from "./CustomerSection";
import { ExtrasSection } from "./ExtrasSection";
import { FulfillmentSection } from "./FulfillmentSection";
import { PaymentSection } from "./PaymentSection";
import { SignInSheet } from "./SignInSheet";
import { useCheckoutForm } from "./use-checkout-form";

interface CheckoutFormProps {
  settings: CheckoutSettings;
  payment: PaymentMethods;
  pickupEnabled: boolean;
  pickupAddress: string | null;
  governorates: Schemas["GovernorateShippingRate"][];
  warrantyVisible: boolean;
}

/** The checkout page body: gates (empty cart, guests not allowed), the numbered sections and the order summary. */
export function CheckoutForm({ settings, payment, pickupEnabled, pickupAddress, governorates, warrantyVisible }: CheckoutFormProps) {
  const t = useTranslations("checkout");
  const fieldNames = useTranslations("checkout.fieldNames");
  const locale = useLocale();
  const session = useSession();
  const [signingIn, setSigningIn] = useState(false);
  const {
    mounted, placed, lines, subtotal, removedNotice, form, set, errors, problem, busy,
    coupon, couponProblem, couponPhone, minimum, quote, formRef, submit, applyCoupon, setCouponProblem, removeCoupon,
    receiptFile, setReceiptFile
  } = useCheckoutForm(settings);

  const body = (): ReactNode => {
    if (!mounted || (!settings.guestCheckoutEnabled && session.status === "loading")) {
      return <Skeleton variant="block" className="h-96 w-full rounded-md" />;
    }
    if (placed) return <p className="py-12 text-center text-body text-text-2">{t("redirecting")}</p>;
    if (lines.length === 0) {
      return (
        <EmptyState
          className="rounded-md border border-border bg-surface"
          icon={ShoppingCart}
          title={t("empty")}
          action={<Button href="/products">{t("browse")}</Button>}
        />
      );
    }
    if (!settings.guestCheckoutEnabled && session.status !== "signedIn") {
      return (
        <EmptyState
          className="rounded-md border border-border bg-surface"
          icon={UserRound}
          title={t("loginRequired")}
          description={t("loginHint")}
          action={<Button onClick={() => setSigningIn(true)}>{t("loginLink")}</Button>}
        />
      );
    }

    const summaryProblem = problem && problem.kind !== "incomplete" ? problem : null;
    const names = Object.fromEntries(FIELD_ORDER.map((field) => [field, fieldNames(field)])) as Record<FieldKey, string>;

    return (
      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col items-start gap-6 lg:flex-row">
        <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
          {removedNotice ? <Alert tone="warning">{t("removedNotice")}</Alert> : null}
          {problem?.kind === "incomplete" ? (
            <Alert tone="danger" title={t("missingTitle")}>
              {t("missingFields", { fields: joinFieldNames(problem.fields, names) })}
            </Alert>
          ) : null}
          <CustomerSection
            form={form} set={set} errors={errors} showLogin={settings.guestCheckoutEnabled && session.status === "signedOut"}
            onLogin={() => setSigningIn(true)}
          />
          <FulfillmentSection
            form={form} set={set} errors={errors} pickupEnabled={pickupEnabled} pickupAddress={pickupAddress}
            governorates={governorates} quote={quote}
          />
          <PaymentSection
            form={form} set={set} errors={errors} payment={payment} settings={settings} pickupEnabled={pickupEnabled}
            receiptFile={receiptFile} onReceiptChange={setReceiptFile}
          />
          <ExtrasSection form={form} set={set} errors={errors} leadSources={settings.leadSources} />
        </div>
        <div className="w-full lg:sticky lg:top-24 lg:w-96 lg:shrink-0">
          <CheckoutSummary
            form={form} set={set} errors={errors} lines={lines} count={itemCount(lines)} subtotal={subtotal} quote={quote} minimum={minimum}
            freeShippingMinimum={settings.freeShippingMinimum} warrantyVisible={warrantyVisible} busy={busy}
            coupon={{
              applied: coupon, problem: couponProblem, phone: couponPhone,
              onApplied: applyCoupon,
              onRemoved: removeCoupon,
              onProblem: setCouponProblem
            }}
            problem={
              summaryProblem ? (
                <Alert tone="danger">
                  {summaryProblem.kind === "invalid" ? (
                    <ul className="flex flex-col gap-1">
                      {summaryProblem.messages.map((message) => (
                        <li key={message}>{humanizeCheckoutDetail(message, locale)}</li>
                      ))}
                    </ul>
                  ) : summaryProblem.kind === "gone" && summaryProblem.detail ? (
                    <p>{humanizeCheckoutDetail(summaryProblem.detail, locale)}</p>
                  ) : (
                    t(`problems.${summaryProblem.kind}`)
                  )}
                  {summaryProblem.kind === "gone" || summaryProblem.kind === "invalid" ? (
                    <Link href="/cart" className="mt-1.5 inline-block font-semibold text-link underline hover:no-underline">{t("backToCart")}</Link>
                  ) : null}
                  {summaryProblem.kind === "signIn" ? (
                    <Button variant="outline" size="sm" className="mt-2" onClick={() => setSigningIn(true)}>{t("loginLink")}</Button>
                  ) : null}
                </Alert>
              ) : null
            }
          />
        </div>
      </form>
    );
  };

  return (
    <>
      {body()}
      <SignInSheet open={signingIn} onClose={() => setSigningIn(false)} />
    </>
  );
}
