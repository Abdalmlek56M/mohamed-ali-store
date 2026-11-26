import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ds/Skeleton";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";

/** The catalog's loading state: the title, the filter column and card skeletons in the same grid, so the page does not jump when results arrive. */
export default async function ProductsLoading() {
  const t = await getTranslations("catalog");
  return (
    <div role="status" aria-label={t("loading")} className={cx(BAR_CONTAINER, "flex flex-col gap-5 py-6 md:py-8")}>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-8 w-64" />
      </div>
      <div className="flex items-start gap-8">
        <Skeleton className="hidden h-120 w-72 shrink-0 lg:block" />
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4 2xl:grid-cols-5">
          {Array.from({ length: 10 }, (_, index) => (
            <Skeleton key={index} variant="card" />
          ))}
        </div>
      </div>
    </div>
  );
}
