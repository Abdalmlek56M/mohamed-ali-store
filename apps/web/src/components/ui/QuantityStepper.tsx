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

/** Minus / count / plus stepper with Montserrat tabular figures. */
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
  const countClass = size === "sm" ? "min-w-6 text-sm" : "min-w-8 text-base";
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1.5">
      <IconButton
        icon={MinusIcon}
        label={decreaseLabel}
        variant="secondary"
        size={size === "sm" ? "sm" : "md"}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      />
      <span dir="ltr" className={`price-num text-center font-bold ${countClass}`}>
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
