import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Stepper } from "@/components/ds/Stepper";
import { formatDateTime } from "@/lib/format";
import { trackingSteps } from "./tracking-steps";

interface OrderProgressProps {
  status: string;
  fulfillmentMethod: string;
  timeline: readonly { status: string; at: string }[];
}

/** Where the order is: a stepper (five steps for delivery, four for pickup) with the date of each step reached; a cancelled order says so. */
export function OrderProgress({ status, fulfillmentMethod, timeline }: OrderProgressProps) {
  const t = useTranslations("orderStatus");
  const locale = useLocale();
  const steps = trackingSteps(status, fulfillmentMethod, timeline);
  const first = steps[0];

  if (first?.status === "Cancelled") {
    return (
      <Alert tone="danger" title={t("Cancelled")}>
        {first.at ? <bdi className="font-price tabular-nums">{formatDateTime(first.at, locale)}</bdi> : null}
      </Alert>
    );
  }

  const current = steps.findIndex((step) => step.state === "current");
  const reached = steps.filter((step) => step.at);

  return (
    <div className="flex flex-col gap-4">
      <Stepper
        current={current < 0 ? steps.length : current}
        steps={steps.map((step) => ({ label: t(step.status), description: step.at ? formatDateTime(step.at, locale) : undefined }))}
      />
      {/* The stepper names only the current step on a phone, so the dates of the others are listed. */}
      <ol className="flex flex-col gap-1 text-small text-text-2 sm:hidden">
        {reached.map((step) => (
          <li key={step.status} className="flex justify-between gap-3">
            <span>{t(step.status)}</span>
            {step.at ? <bdi className="font-price tabular-nums text-text-3">{formatDateTime(step.at, locale)}</bdi> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
