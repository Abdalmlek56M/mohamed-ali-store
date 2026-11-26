import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { cx } from "./variants";

export interface StepperStep {
  label: string;
  description?: string;
}

interface StepperProps {
  steps: StepperStep[];
  /** Zero-based index of the current step. */
  current: number;
  className?: string;
}

/** Checkout and builder steps: done, current, upcoming. On phones only the current label shows. */
export function Stepper({ steps, current, className }: StepperProps) {
  const t = useTranslations("ds");
  return (
    <ol className={cx("flex items-center", className)}>
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={`${index}-${step.label}`} aria-current={active ? "step" : undefined} className={cx("flex items-center", index < steps.length - 1 && "flex-1")}>
            <span className="flex items-center gap-2">
              <span
                className={cx(
                  "inline-flex size-8 shrink-0 items-center justify-center rounded-full border text-small font-semibold tabular-nums",
                  done && "border-primary bg-primary text-on-primary",
                  active && "border-primary bg-primary-soft text-link",
                  !done && !active && "border-border-strong bg-surface text-text-3"
                )}
              >
                {done ? <Check className="size-4" strokeWidth={2.5} aria-hidden="true" /> : index + 1}
              </span>
              <span className={cx("flex-col", active ? "flex" : "hidden sm:flex")}>
                <span className={cx("text-small font-medium", active || done ? "text-text" : "text-text-3")}>
                  {step.label}
                  {done ? <span className="sr-only"> ({t("stepCompleted")})</span> : null}
                </span>
                {step.description ? <span className="text-caption text-text-3">{step.description}</span> : null}
              </span>
            </span>
            {index < steps.length - 1 ? <span aria-hidden="true" className={cx("mx-3 h-px flex-1", done ? "bg-primary" : "bg-border")} /> : null}
          </li>
        );
      })}
    </ol>
  );
}
