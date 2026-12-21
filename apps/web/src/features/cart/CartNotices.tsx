import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import type { CartNotice } from "./cart-notice-rules";

export function CartNotices({ notice, checkout = false }: { notice: CartNotice | null; checkout?: boolean }) {
  const t = useTranslations("cart");
  const payment = useTranslations("checkout");
  if (!notice) return null;
  const { reductions, boardLost, boardRemoved, bundleLost, bundleRemoved, otherRemoved } = notice;
  const messages = [
    otherRemoved && (checkout ? payment("removedNotice") : t("removedNotice")),
    boardRemoved && t("boardRemoved"),
    boardLost && t("boardLost"),
    bundleRemoved ? t("bundleRemoved") : bundleLost && t("bundleLost")
  ].filter(Boolean);

  if (!messages.length && !reductions.length) return <Alert tone="info">{t("updatedNotice")}</Alert>;
  return (
    <Alert tone="warning">
      <ul className="space-y-1 text-small [overflow-wrap:anywhere]">
        {reductions.map(({ code, modelName, original, quantity }) => (
          <li key={code}>
            <bdi className="font-semibold">{modelName}</bdi>{" "}
            {t("quantityReduced", { original, quantity })}
          </li>
        ))}
        {messages.map(message => <li key={String(message)}>{message}</li>)}
      </ul>
    </Alert>
  );
}
