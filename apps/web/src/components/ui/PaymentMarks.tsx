import { useTranslations } from "next-intl";
import type { PaymentMethodKey } from "./payment-marks-rules";

function MarkGlyph({ method }: { method: PaymentMethodKey }) {
  switch (method) {
    case "cash":
      return (
        <svg width="20" height="14" viewBox="0 0 24 16" fill="none" aria-hidden="true" className="shrink-0">
          <rect x="1.5" y="1.5" width="21" height="13" rx="2.5" stroke="#2BD98A" strokeWidth="2" />
          <circle cx="12" cy="8" r="2.6" stroke="#2BD98A" strokeWidth="2" />
          <path d="M5 8h.01M19 8h.01" stroke="#2BD98A" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "instaPay":
      return (
        <svg width="20" height="14" viewBox="0 0 24 16" fill="none" aria-hidden="true" className="shrink-0">
          <rect x="1" y="1" width="22" height="14" rx="3" fill="#4C1D95" />
          <path d="M6.5 11.5L11 4.5h2.4l-4.5 7H6.5z" fill="#F59E0B" />
          <path d="M12.2 11.5l3.2-5 2.1 2.5-3.2 2.5h-2.1z" fill="#EC4899" />
        </svg>
      );
    case "wallet":
      return (
        <svg width="20" height="14" viewBox="0 0 24 16" fill="none" aria-hidden="true" className="shrink-0">
          <rect x="2" y="2.5" width="18" height="11.5" rx="2.5" stroke="#1B8FFF" strokeWidth="2" />
          <path d="M15.5 6.5H22v3.5h-6.5a1.75 1.75 0 0 1 0-3.5z" fill="#86DCFF" />
        </svg>
      );
    case "card":
      return (
        <svg width="22" height="14" viewBox="0 0 26 16" fill="none" aria-hidden="true" className="shrink-0">
          <circle cx="9.5" cy="8" r="5.5" fill="#EB001B" />
          <circle cx="16.5" cy="8" r="5.5" fill="#F79E1B" fillOpacity="0.9" />
        </svg>
      );
    case "fawry":
      return (
        <svg width="20" height="14" viewBox="0 0 24 16" fill="none" aria-hidden="true" className="shrink-0">
          <rect x="1" y="1" width="22" height="14" rx="3" fill="#FFD100" />
          <path d="M6.5 11.5V4.5h6.5v2H9v1.2h3.2v1.8H9v2H6.5z" fill="#005596" />
          <circle cx="16.8" cy="8" r="2.2" fill="#005596" />
        </svg>
      );
  }
}

/** One payment method mark in a crisp bordered badge (Cash, InstaPay, Wallets, Cards, Fawry). */
export function PaymentMark({ method }: { method: PaymentMethodKey }) {
  const t = useTranslations("paymentMarks");
  return (
    <span className="inline-flex h-8 items-center gap-2 rounded-sm border border-line bg-panel-raised px-2.5 text-xs font-bold text-fg">
      <MarkGlyph method={method} />
      <span className={method === "instaPay" || method === "fawry" ? "font-extrabold tracking-tight" : ""}>
        {t(method)}
      </span>
    </span>
  );
}

/** Renders a row of real payment marks. Returns `null` when no methods are enabled. */
export function PaymentMarks({
  methods,
  label,
  className = ""
}: {
  methods: readonly PaymentMethodKey[];
  label?: string;
  className?: string;
}) {
  if (methods.length === 0) return null;
  return (
    <ul aria-label={label} className={`m-0 flex list-none flex-wrap items-center gap-2 p-0 ${className}`}>
      {methods.map((method) => (
        <li key={method} className="flex">
          <PaymentMark method={method} />
        </li>
      ))}
    </ul>
  );
}
