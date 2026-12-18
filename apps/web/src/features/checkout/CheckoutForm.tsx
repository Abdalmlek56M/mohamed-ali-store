"use client";

import { ArrowLeft, ArrowRight, Check, CreditCard, MapPin, ShoppingCart, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import type { Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { Skeleton } from "@/components/ds/Skeleton";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { useSession } from "@/features/auth/use-session";
import { itemCount } from "@/features/cart/cart-rules";
import { Link } from "@/i18n/navigation";
import type { CheckoutSettings, PaymentMethods } from "@/lib/storefront";
import { FIELD_ORDER, joinFieldNames, validateCheckoutStep, type FieldKey } from "./checkout-request";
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

type WizardStep = 1 | 2 | 3;

/** Multi-step Checkout Wizard (Customer → Delivery & Address → Payment & Confirm) with persistent sticky Order Summary. */
export function CheckoutForm({ settings, payment, pickupEnabled, pickupAddress, governorates, warrantyVisible }: CheckoutFormProps) {
  const t = useTranslations("checkout");
  const fieldNames = useTranslations("checkout.fieldNames");
  const locale = useLocale();
  const isAr = locale === "ar";
  const session = useSession();
  const [signingIn, setSigningIn] = useState(false);
  const [step, setStep] = useState<WizardStep>(1);
  const [stepErrors, setStepErrors] = useState<FieldKey[]>([]);
  const {
    mounted, placed, lines, subtotal, removedNotice, updatedNotice, form, set, errors, problem, busy,
    coupon, couponProblem, couponPhone, minimum, quote, formRef, submit, applyCoupon, setCouponProblem, removeCoupon,
    receiptFile, setReceiptFile
  } = useCheckoutForm(settings);

  const combinedErrors = errors.length > 0 ? errors : stepErrors;

  function goToNextStep(target: WizardStep) {
    const missing = validateCheckoutStep(form, step);
    if (missing.length > 0) {
      setStepErrors(missing);
      return;
    }
    setStepErrors([]);
    setStep(target);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function jumpToStep(target: WizardStep) {
    if (target < step) {
      setStepErrors([]);
      setStep(target);
      return;
    }
    if (target === step) return;
    // Validate intermediate steps before jumping ahead
    for (let s = step; s < target; s++) {
      const missing = validateCheckoutStep(form, s as WizardStep);
      if (missing.length > 0) {
        setStep(s as WizardStep);
        setStepErrors(missing);
        return;
      }
    }
    setStepErrors([]);
    setStep(target);
  }

  const wizardSteps: { id: WizardStep; label: string; icon: typeof UserRound }[] = [
    { id: 1, label: t("wizard.step1"), icon: UserRound },
    { id: 2, label: t("wizard.step2"), icon: MapPin },
    { id: 3, label: t("wizard.step3"), icon: CreditCard }
  ];

  const body = (): ReactNode => {
    if (!mounted || (!settings.guestCheckoutEnabled && session.status === "loading")) {
      return <Skeleton variant="block" className="h-96 w-full rounded-2xl" />;
    }
    if (placed) return <p className="py-12 text-center text-body text-text-2">{t("redirecting")}</p>;
    if (lines.length === 0) {
      return (
        <EmptyState
          className="rounded-2xl border-0 bg-surface shadow-xs"
          icon={ShoppingCart}
          title={t("empty")}
          action={<Button href="/products" className="rounded-xl">{t("browse")}</Button>}
        />
      );
    }
    if (!settings.guestCheckoutEnabled && session.status !== "signedIn") {
      return (
        <EmptyState
          className="rounded-2xl border-0 bg-surface shadow-xs"
          icon={UserRound}
          title={t("loginRequired")}
          description={t("loginHint")}
          action={<Button onClick={() => setSigningIn(true)} className="rounded-xl">{t("loginLink")}</Button>}
        />
      );
    }

    const summaryProblem = problem && problem.kind !== "incomplete" ? problem : null;
    const names = Object.fromEntries(FIELD_ORDER.map((field) => [field, fieldNames(field)])) as Record<FieldKey, string>;
    const activeMissing = problem?.kind === "incomplete" ? problem.fields : stepErrors;

    return (
      <form
        ref={formRef}
        onSubmit={(event) => {
          if (step < 3) {
            event.preventDefault();
            goToNextStep((step + 1) as WizardStep);
            return;
          }
          // If customer hit Submit with missing fields in step 1 or 2, bounce cleanly to that step
          const s1 = validateCheckoutStep(form, 1);
          if (s1.length > 0) {
            event.preventDefault();
            setStep(1);
            setStepErrors(s1);
            return;
          }
          const s2 = validateCheckoutStep(form, 2);
          if (s2.length > 0) {
            event.preventDefault();
            setStep(2);
            setStepErrors(s2);
            return;
          }
          void submit(event);
        }}
        noValidate
        className="flex flex-col gap-6 pb-24"
      >
        {/* Sleek clickable 3-step progress bar */}
        <nav aria-label={t("wizard.navLabel")} className="rounded-2xl bg-surface p-2.5 shadow-xs sm:p-4">
          <ol className="grid grid-cols-3 gap-1.5 sm:gap-4">
            {wizardSteps.map(({ id, label, icon: Icon }) => {
              const done = id < step;
              const current = id === step;
              return (
                <li key={id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => jumpToStep(id)}
                    aria-current={current ? "step" : undefined}
                    className={cx(
                      "flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-caption font-semibold transition-[background-color,color,box-shadow] duration-200 ease-standard sm:justify-start sm:gap-2 sm:px-4 sm:py-2.5 sm:text-small",
                      current
                        ? "bg-primary text-on-primary shadow-sm"
                        : done
                          ? "bg-primary-soft/80 text-link hover:bg-primary-soft"
                          : "bg-surface-2 text-text-3 hover:bg-surface-3 hover:text-text-2"
                    )}
                  >
                    <span
                      className={cx(
                        "inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold sm:size-6 sm:text-caption",
                        current ? "bg-white/20 text-on-primary" : done ? "bg-primary text-on-primary" : "bg-surface text-text-3"
                      )}
                    >
                      {done ? <Check className="size-3.5" strokeWidth={2.2} aria-hidden="true" /> : id}
                    </span>
                    <Icon className="hidden size-4 shrink-0 sm:inline-block" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    <span className="truncate">{label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="flex flex-col items-start gap-6 lg:flex-row">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
            {removedNotice ? <Alert tone="warning">{t("removedNotice")}</Alert> : null}
            {updatedNotice ? <Alert tone="info">{t("updatedNotice")}</Alert> : null}
            {activeMissing.length > 0 ? (
              <Alert tone="danger" title={t("missingTitle")}>
                {t("missingFields", { fields: joinFieldNames(activeMissing, names) })}
              </Alert>
            ) : null}

            {/* Compact previous-step recap strip on Steps 2 & 3 so mobile buyers never lose track of typed info */}
            {step > 1 ? (
              <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-surface p-3 text-small shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 truncate text-text-2">
                    <span className="font-semibold text-text">{form.name}</span>
                    {form.phone ? (
                      <>
                        {" · "}
                        <bdi dir="ltr" className="font-price tabular-nums">{form.phone}</bdi>
                      </>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="shrink-0 text-caption font-semibold text-link hover:underline"
                  >
                    {t("wizard.editStep")}
                  </button>
                </div>
                {step === 3 ? (
                  <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
                    <div className="min-w-0 flex-1 truncate text-text-2">
                      {form.fulfillment === "Pickup"
                        ? t("wizard.recapPickup")
                        : (() => {
                            const gov = governorates.find((g) => g.code === form.governorate);
                            const govName = gov ? (isAr ? gov.name : gov.nameEn) : form.governorate;
                            return [govName, form.area, form.street].filter(Boolean).join(" — ");
                          })()}
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="shrink-0 text-caption font-semibold text-link hover:underline"
                    >
                      {t("wizard.editStep")}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {step === 1 ? (
              <div className="animate-fade-in flex flex-col gap-4">
                <CustomerSection
                  form={form} set={set} errors={combinedErrors} showLogin={settings.guestCheckoutEnabled && session.status === "signedOut"}
                  onLogin={() => setSigningIn(true)}
                />
                <div className="flex justify-end">
                  <Button type="button" size="lg" iconEnd={ArrowRight} flipIconEnd className="min-h-[46px] w-full rounded-xl px-7 shadow-sm sm:w-auto" onClick={() => goToNextStep(2)}>
                    {t("wizard.continueDelivery")}
                  </Button>
                </div>
              </div>
            ) : null}

            {step === 2 ? (
              <div className="animate-fade-in flex flex-col gap-4">
                <FulfillmentSection
                  form={form} set={set} errors={combinedErrors} pickupEnabled={pickupEnabled} pickupAddress={pickupAddress}
                  governorates={governorates} quote={quote}
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button type="button" variant="outline" size="lg" iconStart={isAr ? ArrowRight : ArrowLeft} className="min-h-[46px] rounded-xl px-5" onClick={() => setStep(1)}>
                    {t("wizard.back")}
                  </Button>
                  <Button type="button" size="lg" iconEnd={ArrowRight} flipIconEnd className="min-h-[46px] flex-1 rounded-xl px-7 shadow-sm sm:flex-initial" onClick={() => goToNextStep(3)}>
                    {t("wizard.continuePayment")}
                  </Button>
                </div>
              </div>
            ) : null}

            {step === 3 ? (
              <div className="animate-fade-in flex flex-col gap-4">
                <PaymentSection
                  form={form} set={set} errors={combinedErrors} payment={payment} settings={settings} pickupEnabled={pickupEnabled}
                  receiptFile={receiptFile} onReceiptChange={setReceiptFile}
                />
                <ExtrasSection form={form} set={set} errors={combinedErrors} leadSources={settings.leadSources} />
                <div className="flex items-center justify-start">
                  <Button type="button" variant="outline" size="md" iconStart={isAr ? ArrowRight : ArrowLeft} className="min-h-[42px] rounded-xl px-5" onClick={() => setStep(2)}>
                    {t("wizard.backAddress")}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="w-full lg:sticky lg:top-24 lg:w-[400px] lg:shrink-0">
            <CheckoutSummary
              form={form} set={set} errors={combinedErrors} lines={lines} count={itemCount(lines)} subtotal={subtotal} quote={quote} minimum={minimum}
              freeShippingMinimum={settings.freeShippingMinimum} warrantyVisible={warrantyVisible} busy={busy} canSubmit={step === 3}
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
