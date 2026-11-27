import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ds/Skeleton";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { BUILDS_GRID_CLASS } from "@/features/builds/builds-layout";

/** The builds list's loading state: the title, the filter row and card skeletons in the same grid. */
export default async function BuildsLoading() {
  const t = await getTranslations("builds");
  return (
    <div role="status" aria-label={t("loading")} className={cx(BAR_CONTAINER, "flex flex-col gap-5 py-6 md:py-8")}>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-8 w-64" />
      </div>
      <Skeleton className="h-10 w-full" />
      <div className={BUILDS_GRID_CLASS}>
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} variant="card" />
        ))}
      </div>
    </div>
  );
}
