import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChoiceSquareMarker } from "@/components/ui/ChoiceRow";
import { Price } from "@/components/ui/Price";
import { Link } from "@/i18n/navigation";
import { formatAmount } from "@/lib/format";

export interface TicketPart {
  key?: string;
  name: string;
  condition?: "New" | "Used" | null;
  quantity?: number;
}

export interface TicketAddon {
  id: string;
  name: string;
  price: number;
  selected?: boolean;
  onToggle?: () => void;
}

export interface TicketProps {
  title?: ReactNode;
  href?: string;
  /** Short plain label at the top-end corner (e.g. usage "ألعاب" or offer label). */
  tag?: ReactNode;
  parts?: readonly TicketPart[];
  addons?: readonly TicketAddon[];
  addonsLabel?: string;
  /** Custom body content (used on the product page purchase ticket for stock & context prices). */
  children?: ReactNode;
  total: number;
  previousTotal?: number | null;
  totalLabel?: string;
  soldOut?: boolean;
  /** Highlights the ticket frame border in brand blue for top deals. */
  featured?: boolean;
  actions?: ReactNode;
  className?: string;
}

/**
 * Counter Ticket (`brief.md §3, §4, §4.1`):
 * Used for Deals, Bundles, and the Desktop Product Purchase Panel.
 * Features the signature 45° diagonal cut corner with continuous outline, compact parts list,
 * optional add-ons with their own prices, and a prominent Montserrat total.
 */
export function Ticket({
  title,
  href,
  tag,
  parts,
  addons,
  addonsLabel,
  children,
  total,
  previousTotal = null,
  totalLabel,
  soldOut = false,
  featured = false,
  actions,
  className = ""
}: TicketProps) {
  const locale = useLocale();
  const tc = useTranslations("common.condition");
  const currency = locale === "ar" ? "ج.م" : "EGP";

  return (
    <article className={`ticket-frame min-w-0 max-w-full ${featured ? "ticket-frame-featured" : ""} ${soldOut ? "opacity-70" : ""} ${className}`}>
      <div className="ticket-body flex h-full min-w-0 flex-col gap-3 p-4 sm:p-5">
        {title !== undefined || tag !== undefined ? (
          <div className="flex min-w-0 items-start justify-between gap-3 pe-2">
            {title !== undefined ? (
              href ? (
                <Link
                  href={href}
                  className="m-0 min-w-0 flex-1 text-base font-extrabold leading-snug text-fg transition-colors duration-150 hover:text-blue-text [overflow-wrap:anywhere]"
                >
                  {title}
                </Link>
              ) : (
                <h3 className="m-0 min-w-0 flex-1 type-section-title text-fg [overflow-wrap:anywhere]">{title}</h3>
              )
            ) : (
              <span />
            )}
            {tag ? <span className="tag-cut-cyan shrink-0">{tag}</span> : null}
          </div>
        ) : null}

        {parts && parts.length > 0 ? (
          <ul className="m-0 flex min-w-0 list-none flex-col gap-1.5 border-t border-line pt-3 p-0 text-sm">
            {parts.map((part, idx) => (
              <li key={part.key ?? `${part.name}-${idx}`} className="flex min-w-0 items-baseline justify-between gap-2">
                <span dir="ltr" className="min-w-0 flex-1 truncate text-start font-medium text-fg [unicode-bidi:isolate]">
                  {part.quantity && part.quantity > 1 ? `${part.quantity}× ` : ""}
                  {part.name}
                </span>
                {part.condition ? (
                  <span className={`shrink-0 text-xs ${part.condition === "New" ? "font-bold text-blue-text" : "text-muted"}`}>
                    {tc(part.condition)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        {children}

        {addons && addons.length > 0 ? (
          <div className="flex min-w-0 flex-col gap-1.5 border-t border-dashed border-line-strong pt-2.5">
            {addonsLabel ? <span className="type-label font-bold">{addonsLabel}</span> : null}
            <ul className="m-0 flex min-w-0 list-none flex-col gap-1 p-0">
              {addons.map((addon) => {
                const formattedAddonPrice = `${formatAmount(addon.price)} ${currency}`;
                const lineContent = (
                  <>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      {addon.onToggle ? (
                        <ChoiceSquareMarker checked={Boolean(addon.selected)} />
                      ) : (
                        <span aria-hidden="true" className="price-num font-bold text-cyan-text">+</span>
                      )}
                      <span dir="ltr" className="min-w-0 flex-1 truncate text-start text-xs font-semibold text-fg [unicode-bidi:isolate]">
                        {addon.name}
                      </span>
                    </span>
                    <span dir="ltr" className="price-num shrink-0 text-xs font-extrabold text-cyan-text">
                      {formattedAddonPrice}
                    </span>
                  </>
                );

                return (
                  <li key={addon.id} className="min-w-0">
                    {addon.onToggle ? (
                      <button
                        type="button"
                        aria-pressed={Boolean(addon.selected)}
                        onClick={addon.onToggle}
                        className="flex w-full min-w-0 items-center justify-between gap-2.5 rounded-sm px-1.5 py-1.5 text-start transition-colors duration-150 hover:bg-panel-raised"
                      >
                        {lineContent}
                      </button>
                    ) : (
                      <div className="flex min-w-0 items-center justify-between gap-2.5 py-0.5">{lineContent}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className="mt-auto flex min-w-0 flex-wrap items-end justify-between gap-3 border-t border-dashed border-line-strong pt-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            {totalLabel ? <span className="type-label">{totalLabel}</span> : null}
            <Price amount={total} previousAmount={previousTotal} size="xl" tone="deal" soldOut={soldOut} />
          </div>
          {actions ? <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      </div>
    </article>
  );
}
