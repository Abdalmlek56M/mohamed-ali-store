import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { CartIcon, CpuIcon } from "@/components/ui/icons";

const CELLS = [
  { theme: "dark", dir: "rtl", heading: "Dark · RTL (العربية)", name: "AMD Ryzen 5 5600 + B550M Bundle", condition: "مستعمل", deal: "عرض باندل", spec: "128 GB M.2", addonPrice: "700 ج.م", cta: "أضف للسلة", price: "8,950", currency: "ج.م" },
  { theme: "light", dir: "rtl", heading: "Light · RTL (العربية)", name: "NVIDIA GeForce RTX 4060 8GB", condition: "جديد", deal: "سعر خاص", spec: "650W PSU", addonPrice: "2,100 ج.م", cta: "أضف للسلة", price: "16,400", currency: "ج.م" },
  { theme: "dark", dir: "ltr", heading: "Dark · LTR (English)", name: "AMD Ryzen 5 5600 + B550M Bundle", condition: "Used", deal: "Bundle deal", spec: "128 GB M.2", addonPrice: "+ EGP 700", cta: "Add to cart", price: "8,950", currency: "EGP" },
  { theme: "light", dir: "ltr", heading: "Light · LTR (English)", name: "NVIDIA GeForce RTX 4060 8GB", condition: "New", deal: "Special offer", spec: "650W PSU", addonPrice: "+ EGP 2,100", cta: "Add to cart", price: "16,400", currency: "EGP" }
] as const;

/** Simultaneous 2×2 matrix rendering primitives across Dark/Light themes and RTL/LTR directions. */
export function KitMatrix() {
  return (
    <div className="grid min-w-0 gap-4 md:grid-cols-2">
      {CELLS.map((cell) => (
        <div
          key={`${cell.theme}-${cell.dir}`}
          data-theme={cell.theme}
          dir={cell.dir}
          className="min-w-0 overflow-hidden rounded-lg border border-line bg-canvas p-3 text-fg sm:p-4"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span dir="ltr" className="price-num text-xs font-extrabold text-muted">{cell.heading}</span>
            <Badge tone="deal">{cell.deal}</Badge>
          </div>
          <Card padding="sm" interactive className="gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span dir="ltr" className="min-w-0 flex-1 text-start text-sm font-extrabold text-fg [unicode-bidi:isolate]">
                {cell.name}
              </span>
              <Badge tone={cell.theme === "light" ? "primary" : "neutral"}>{cell.condition}</Badge>
            </div>
            <div className="diagonal-divider" />
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Chip selected icon={CpuIcon} meta={cell.dir === "rtl" ? <span>{cell.addonPrice}</span> : <bdi dir="ltr">{cell.addonPrice}</bdi>}>
                <bdi dir="ltr">{cell.spec}</bdi>
              </Chip>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="inline-flex items-baseline gap-1 text-cyan-text">
                {cell.dir === "rtl" ? (
                  <>
                    <span dir="ltr" className="price-num text-xl font-black leading-none sm:text-2xl">{cell.price}</span>
                    <span className="text-xs font-bold">{cell.currency}</span>
                  </>
                ) : (
                  <>
                    <span className="price-num text-xs font-bold">{cell.currency}</span>
                    <span dir="ltr" className="price-num text-xl font-black leading-none sm:text-2xl">{cell.price}</span>
                  </>
                )}
              </span>
              <Button variant="primary" size="sm" icon={CartIcon}>
                {cell.cta}
              </Button>
            </div>
          </Card>
        </div>
      ))}
    </div>
  );
}
