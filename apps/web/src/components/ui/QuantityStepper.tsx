"use client";

import { MinusIcon, PlusIcon } from "./icons";
import { IconButton } from "./Button";

interface QuantityStepperProps {
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
  decreaseLabel: string;
  increaseLabel: string;
  size?: "sm" | "md";
}

/**
 * Counter `[-] n [+]` stepper (`brief.md §4.1`):
 * Two square 2 px-outlined buttons flanking a tabular Montserrat 800 count.
 */
export function QuantityStepper({
  value,
  min = 1,
  max,
  onChange,
  label,
  decreaseLabel,
  increaseLabel,
  size = "md"
}: QuantityStepperProps) {
  const boxSize = size === "sm" ? "h-9 max-sm:h-10 min-w-9 text-sm" : "h-10 min-w-10 text-base";
  return (
    <div role="group" aria-label={label} className="inline-flex items-center gap-1">
      <IconButton
        icon={MinusIcon}
        label={decreaseLabel}
        variant="secondary"
        size={size === "sm" ? "sm" : "md"}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      />
      <span
        dir="ltr"
        className={`price-num inline-flex items-center justify-center rounded-sm border border-line bg-panel-raised px-2 font-extrabold text-fg ${boxSize}`}
      >
        {value}
      </span>
      <IconButton
        icon={PlusIcon}
        label={increaseLabel}
        variant="secondary"
        size={size === "sm" ? "sm" : "md"}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      />
    </div>
  );
}
