import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { cx, ICON_STROKE, type Size } from "./variants";

const SIZES: Record<Size, string> = { sm: "size-4", md: "size-5", lg: "size-6" };

interface SpinnerProps {
  size?: Size;
  /** Hides the spinner from assistive technology when a parent already announces the busy state. */
  decorative?: boolean;
  className?: string;
}

export function Spinner({ size = "md", decorative = false, className }: SpinnerProps) {
  const t = useTranslations("ds");
  return (
    <span role={decorative ? undefined : "status"} aria-hidden={decorative || undefined} className={cx("inline-flex", className)}>
      <LoaderCircle className={cx("motion-safe:animate-spin", SIZES[size])} strokeWidth={ICON_STROKE} aria-hidden="true" />
      {decorative ? null : <span className="sr-only">{t("loading")}</span>}
    </span>
  );
}
