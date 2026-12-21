import { BrandLogo } from "@/components/ds/BrandLogo";

/** The faint store name tilted across the invoice's background (the "background logo" setting). In print it sits on the first page. */
export function InvoiceBackgroundMark({ storeName }: { storeName: string }) {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 flex select-none items-center justify-center overflow-hidden print:bottom-auto print:h-[270mm]">
      <span dir="ltr" className="-rotate-[28deg] whitespace-nowrap text-[43px] font-bold uppercase tracking-wide text-text opacity-[0.04] [print-color-adjust:exact]">{storeName}</span>
    </span>
  );
}

/** The navy band at the top of the invoice (switching to crisp ink-saving B&W on print): logo, store name, title and sale kind. */
export function InvoiceHeader({ storeName, title, kindLabel, bw = false }: { storeName: string; title: string; kindLabel?: string | null; bw?: boolean }) {
  return (
    <header
      className={
        bw
          ? "flex items-center justify-between gap-6 border-b-2 border-text bg-surface px-8 py-5 text-text"
          : "flex items-center justify-between gap-6 border-b-4 border-primary bg-bar px-8 py-5 text-on-bar [print-color-adjust:exact] print:border-b-2 print:border-text print:bg-surface print:text-text print:px-0 print:py-4"
      }
    >
      <div className="flex min-w-0 items-center gap-3">
        {bw ? (
          <BrandLogo size="lg" showName={false} mono />
        ) : (
          <>
            <span className="print:hidden"><BrandLogo size="lg" showName={false} /></span>
            <span className="hidden print:inline-flex"><BrandLogo size="lg" showName={false} mono /></span>
          </>
        )}
        <span dir="auto" className="font-display text-h3 font-bold leading-tight [overflow-wrap:anywhere]">{storeName}</span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 text-end">
        <span className="text-[28px] leading-tight font-bold">{title}</span>
        {kindLabel ? <span className="text-body opacity-80 print:opacity-100">{kindLabel}</span> : null}
      </div>
    </header>
  );
}
