"use client";

import { useEffect, useRef, useState } from "react";
import { Price } from "./Price";

interface AnimatedPriceProps {
  productAmount?: boolean;
  amount: number;
  previousAmount?: number;
  size?: "sm" | "md" | "xl";
  showSaving?: boolean;
  soldOut?: boolean;
  className?: string;
}

const DURATION_MS = 460;

/** Smoothly rolls/tweens numeric price changes with an ease-out cubic curve (respects reduced motion). */
export function AnimatedPrice({ amount, previousAmount, size = "xl", showSaving = false, soldOut = false, className, productAmount }: AnimatedPriceProps) {
  const [displayed, setDisplayed] = useState(amount);
  const currentRef = useRef(amount);

  useEffect(() => {
    const startValue = currentRef.current;
    if (startValue === amount) return;
    if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      currentRef.current = amount;
      const id = window.requestAnimationFrame(() => setDisplayed(amount));
      return () => window.cancelAnimationFrame(id);
    }

    let frame = 0;
    const startTime = performance.now();
    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(startValue + (amount - startValue) * eased);
      currentRef.current = next;
      setDisplayed(next);
      if (t < 1) {
        frame = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = amount;
        setDisplayed(amount);
      }
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [amount]);

  return <Price productAmount={productAmount} amount={displayed} previousAmount={previousAmount} size={size} showSaving={showSaving} soldOut={soldOut} className={className} />;
}
