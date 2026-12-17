import { Logo } from "@/components/ui/Logo";

/** The faint store name tilted across the invoice's background (the "background logo" setting). In print it sits on the first page. */
export function InvoiceBackgroundMark({ storeName }: { storeName: string }) {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 flex select-none items-center justify-center overflow-hidden print:bottom-auto print:h-[270mm]">
      <span dir="ltr" className="-rotate-[28deg] whitespace-nowrap text-[96px] font-bold uppercase tracking-widest text-ink opacity-[0.04] [print-color-adjust:exact]">{storeName}</span>
    </span>
  );
}

/** The graphite band at the top of the invoice (switching to crisp ink-saving B&W on print): logo, store name, title and sale kind. */
export function InvoiceHeader({ storeName, title, kindLabel, bw = false }: { storeName: string; title: string; kindLabel?: string | null; bw?: boolean }) {
  return (
    <header
      className={
        bw
          ? "flex items-center justify-between gap-6 border-b-2 border-ink bg-surface px-8 py-5 text-ink"
          : "flex items-center justify-between gap-6 border-b-4 border-orange bg-carbon px-8 py-5 text-on-carbon [print-color-adjust:exact] print:border-b-2 print:border-ink print:bg-surface print:text-ink print:px-0 print:py-4"
      }
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        {bw ? (
          <Logo width={150} variant="mono" />
        ) : (
          <>
            <span className="print:hidden"><Logo width={150} /></span>
            <span className="hidden print:inline-flex"><Logo width={150} variant="mono" /></span>
          </>
        )}
        <span className="text-xs opacity-80 print:opacity-100">{storeName}</span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 text-end">
        <span className="text-[28px] leading-tight font-bold">{title}</span>
        {kindLabel ? <span className="text-sm opacity-80 print:opacity-100">{kindLabel}</span> : null}
      </div>
    </header>
  );
}
