"use client";

import { ShoppingCart } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { Progress } from "@/components/ds/Progress";
import { Skeleton } from "@/components/ds/Skeleton";
import { Spinner } from "@/components/ds/Spinner";
import { Toast } from "@/components/ds/Toast";
import { ToastRegion } from "@/components/ds/ToastRegion";
import { useToasts } from "@/components/ds/use-toasts";
import { KitBlock, KitCell, KitSection } from "./KitSection";

export function KitFeedback() {
  const t = useTranslations("kit");
  const { toasts, show, dismiss } = useToasts();

  return (
    <KitSection id="feedback" title={t("section.feedback")}>
      <KitBlock title="Alert">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Alert tone="info" title={t("s.alertInfoTitle")}>
            {t("s.alertInfoText")}
          </Alert>
          <Alert tone="success" title={t("s.alertSuccessTitle")}>
            {t("s.alertSuccessText")}
          </Alert>
          <Alert tone="warning" title={t("s.alertWarningTitle")}>
            {t("s.alertWarningText")}
          </Alert>
          <Alert tone="danger" title={t("s.alertDangerTitle")} action={<Button size="sm" variant="outline">{t("s.tryAgain")}</Button>}>
            {t("s.alertDangerText")}
          </Alert>
        </div>
      </KitBlock>

      <KitBlock title="Toast" note={t("s.toastNote")}>
        <div className="flex flex-wrap items-start gap-4">
          <Button variant="outline" iconStart={ShoppingCart} onClick={() => show(t("s.addedToCart"), { label: t("s.viewCart"), href: "/" })}>
            {t("s.showToast")}
          </Button>
          <div className="w-full max-w-sm">
            <Toast toast={{ id: 0, message: t("s.addedToCart"), action: { label: t("s.viewCart"), href: "/" } }} onClose={() => undefined} duration={86400000} />
          </div>
        </div>
        <ToastRegion toasts={toasts} onClose={dismiss} />
      </KitBlock>

      <KitBlock title="Skeleton">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
          <KitCell caption="card">
            <Skeleton variant="card" />
          </KitCell>
          <KitCell caption="text">
            <Skeleton variant="text" lines={4} />
          </KitCell>
          <KitCell caption="row" className="sm:col-span-2">
            <div className="divide-y divide-border rounded-md border border-border bg-surface px-3">
              <Skeleton variant="row" />
              <Skeleton variant="row" />
            </div>
          </KitCell>
        </div>
      </KitBlock>

      <KitBlock title="EmptyState">
        <div className="rounded-md border border-dashed border-border-strong bg-surface">
          <EmptyState icon={ShoppingCart} title={t("s.emptyTitle")} description={t("s.emptyText")} action={<Button href="/">{t("s.browse")}</Button>} />
        </div>
      </KitBlock>

      <KitBlock title="Spinner · Progress">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <KitCell caption="Spinner · sm / md / lg">
            <div className="flex items-center gap-4 text-primary">
              <Spinner size="sm" />
              <Spinner />
              <Spinner size="lg" />
            </div>
          </KitCell>
          <KitCell caption="Progress">
            <div className="flex flex-col gap-4">
              <Progress value={0} label={t("s.upload")} showLabel />
              <Progress value={45} label={t("s.upload")} showLabel />
              <Progress value={100} label={t("s.upload")} showLabel tone="success" />
              <Progress value={70} label={t("s.upload")} tone="warning" />
              <Progress value={30} label={t("s.upload")} tone="danger" />
            </div>
          </KitCell>
        </div>
      </KitBlock>
    </KitSection>
  );
}
