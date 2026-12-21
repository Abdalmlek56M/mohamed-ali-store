import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Check } from "lucide-react";
import { cx } from "@/components/ds/variants";
import { formatDateTime } from "@/lib/format";
import { trackingSteps } from "./tracking-steps";

interface OrderProgressProps {
  status: string;
  fulfillmentMethod: string;
  timeline: readonly { status: string; at: string }[];
}

/** Where the order is: a timeline (five steps for delivery, four for pickup) with the date of each step reached; a cancelled order says so. */
export function OrderProgress({ status, fulfillmentMethod, timeline }: OrderProgressProps) {
  const t = useTranslations("orderStatus");
  const ds = useTranslations("ds");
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

  return (
    <div className="@container/timeline">
      <ol className="flex flex-col @min-[38rem]/timeline:flex-row">
        {steps.map((step, index) => {
          const done = step.state === "done";
          const current = step.state === "current";
          return (
            <li
              key={step.status}
              aria-current={current ? "step" : undefined}
              className="relative flex min-w-0 flex-1 items-center gap-3 py-1.5 @min-[38rem]/timeline:flex-col @min-[38rem]/timeline:gap-1.5 @min-[38rem]/timeline:text-center"
            >
              {index < steps.length - 1 ? (
                <span aria-hidden="true" className={cx(
                  "absolute start-4 top-1/2 h-full w-px @min-[38rem]/timeline:start-1/2 @min-[38rem]/timeline:top-[1.375rem] @min-[38rem]/timeline:h-px @min-[38rem]/timeline:w-full",
                  done ? "bg-primary" : "bg-border-strong"
                )} />
              ) : null}
              <span aria-hidden="true" className={cx(
                "relative grid size-8 shrink-0 place-items-center rounded-full border text-small font-bold tabular-nums ring-[3px] ring-surface",
                done && "border-primary bg-primary text-on-primary",
                current && "border-primary bg-primary-soft text-link",
                !done && !current && "border-border bg-surface-2 text-text-2"
              )}>
                {done ? <Check className="size-4" strokeWidth={2.5} /> : index + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 @min-[38rem]/timeline:flex-col @min-[38rem]/timeline:justify-start">
                <span className={cx("text-small", current ? "font-bold text-link" : done ? "font-semibold text-text" : "text-text-2")}>
                  {t(step.status)}
                  {done ? <span className="sr-only"> ({ds("stepCompleted")})</span> : null}
                </span>
                {step.at ? <time dateTime={step.at} className="font-price text-caption text-text-2 tabular-nums"><bdi>{formatDateTime(step.at, locale)}</bdi></time> : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
