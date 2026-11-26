import { Button } from "@/components/ui/Button";
import { ChoiceSquareMarker } from "@/components/ui/ChoiceRow";
import { CartIcon } from "@/components/ui/icons";

const CELLS = [
  {
    theme: "dark",
    dir: "rtl",
    heading: "Dark · RTL (العربية)",
    name: "AMD Ryzen 5 5600 + B550M + Tower Cooler",
    condition: "مستعمل",
    isNew: false,
    deal: "عرض باندل",
    addon: "+ 128 GB NVMe M.2",
    addonPrice: "700 ج.م",
    state: "متاح للتسليم",
    cta: "أضف للسلة",
    price: "8,950",
    oldPrice: "9,600",
    currency: "ج.م"
  },
  {
    theme: "light",
    dir: "rtl",
    heading: "Light · RTL (العربية)",
    name: "MSI GeForce RTX 4060 VENTUS 2X 8GB OC",
    condition: "جديد",
    isNew: true,
    deal: "سعر عرض",
    addon: "+ 650W 80+ Bronze PSU",
    addonPrice: "2,100 ج.م",
    state: "متاح في الفرع",
    cta: "أضف للسلة",
    price: "16,400",
    oldPrice: "17,200",
    currency: "ج.م"
  },
  {
    theme: "dark",
    dir: "ltr",
    heading: "Dark · LTR (English)",
    name: "AMD Ryzen 5 5600 + B550M + Tower Cooler",
    condition: "Used",
    isNew: false,
    deal: "Bundle offer",
    addon: "+ 128 GB NVMe M.2",
    addonPrice: "700 EGP",
    state: "Ready to ship",
    cta: "Add to cart",
    price: "8,950",
    oldPrice: "9,600",
    currency: "EGP"
  },
  {
    theme: "light",
    dir: "ltr",
    heading: "Light · LTR (English)",
    name: "MSI GeForce RTX 4060 VENTUS 2X 8GB OC",
    condition: "New",
    isNew: true,
    deal: "Special rate",
    addon: "+ 650W 80+ Bronze PSU",
    addonPrice: "2,100 EGP",
    state: "In stock",
    cta: "Add to cart",
    price: "16,400",
    oldPrice: "17,200",
    currency: "EGP"
  }
] as const;

/** Simultaneous 2×2 matrix rendering Counter tickets, 45° cut tags, square choices, and trailing-icon buttons across Dark/Light × RTL/LTR. */
export function KitMatrix() {
  return (
    <div className="grid min-w-0 gap-4 md:grid-cols-2">
      {CELLS.map((cell) => (
        <div
          key={`${cell.theme}-${cell.dir}`}
          data-theme={cell.theme}
          dir={cell.dir}
          className="min-w-0 overflow-hidden rounded-md border border-line bg-canvas p-3 text-fg sm:p-4"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span dir="ltr" className="price-num text-xs font-extrabold text-muted">
              {cell.heading}
            </span>
            <span className="inline-flex items-center gap-2 text-xs font-bold text-fg">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-[2px] bg-success" />
              <span>{cell.state}</span>
            </span>
          </div>

          <article className="ticket-frame ticket-frame-featured">
            <div className="ticket-body flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2 pe-2">
                <span dir="ltr" className="min-w-0 flex-1 text-start text-sm font-extrabold text-fg [unicode-bidi:isolate]">
                  {cell.name}
                </span>
                {cell.isNew ? (
                  <span className="tag-cut-cyan">{cell.condition}</span>
                ) : (
                  <span className="tag-cut-frame">
                    <span className="tag-cut-body">{cell.condition}</span>
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 rounded-sm border-2 border-blue bg-blue-soft px-3 py-2 text-xs font-bold text-fg">
                <span className="flex min-w-0 items-center gap-2.5">
                  <ChoiceSquareMarker checked />
                  <bdi dir="ltr" className="truncate">{cell.addon}</bdi>
                </span>
                <span dir="ltr" className="price-num shrink-0 font-extrabold text-cyan-text">
                  {cell.addonPrice}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                <span className="inline-flex flex-wrap items-baseline gap-2">
                  <span className="inline-flex items-baseline gap-1 text-cyan-text">
                    <span dir="ltr" className="price-num text-xl font-black leading-none sm:text-2xl">
                      {cell.price}
                    </span>
                    <span className="price-num text-xs font-bold opacity-85">{cell.currency}</span>
                  </span>
                  <span dir="ltr" className="price-num text-xs font-semibold text-muted line-through">
                    {cell.oldPrice}
                  </span>
                </span>
                <Button variant="primary" size="md" icon={CartIcon}>
                  {cell.cta}
                </Button>
              </div>
            </div>
          </article>
        </div>
      ))}
    </div>
  );
}
