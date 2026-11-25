"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { LocaleSwitch } from "@/components/layout/LocaleSwitch";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Badge } from "@/components/ui/Badge";
import { Button, IconButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ChoiceTile } from "@/components/ui/ChoiceTile";
import { Chip } from "@/components/ui/Chip";
import { ConditionBadge } from "@/components/ui/ConditionBadge";
import { CopyButton } from "@/components/ui/CopyButton";
import { CountBadge } from "@/components/ui/CountBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBlock } from "@/components/ui/ErrorBlock";
import { Field, TextArea } from "@/components/ui/Field";
import {
  BoardIcon, BoxIcon, CartIcon, CaseIcon, CpuIcon, FanIcon, FilterIcon, GpuIcon, GridIcon,
  HomeIcon, MonitorIcon, PowerIcon, RamIcon, SearchIcon, ShieldIcon, StorageIcon, TrashIcon, TruckIcon, UserIcon, WhatsAppIcon
} from "@/components/ui/icons";
import { Logo } from "@/components/ui/Logo";
import { PageHeader } from "@/components/ui/PageHeader";
import { ALL_PAYMENT_METHODS } from "@/components/ui/payment-marks-rules";
import { PaymentMarks } from "@/components/ui/PaymentMarks";
import { Price } from "@/components/ui/Price";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { Select } from "@/components/ui/Select";
import { Sheet } from "@/components/ui/Sheet";
import { SkeletonCards } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StockDot } from "@/components/ui/StockDot";
import { Tabs } from "@/components/ui/Tabs";
import { WarrantyTag } from "@/components/ui/WarrantyTag";
import { KitMatrix } from "./KitMatrix";

const SWATCHES = [
  { name: "--canvas", sample: "bg-canvas border-line-strong" },
  { name: "--panel", sample: "bg-panel border-line-strong" },
  { name: "--panel-raised", sample: "bg-panel-raised border-line-strong" },
  { name: "--blue (#1B8FFF)", sample: "bg-blue border-blue" },
  { name: "--cyan (#86DCFF)", sample: "bg-cyan border-cyan" },
  { name: "--success", sample: "bg-success border-success" },
  { name: "--warning", sample: "bg-warning border-warning" },
  { name: "--danger", sample: "bg-danger border-danger" }
] as const;

const HARDWARE_ICONS = [
  HomeIcon, GridIcon, SearchIcon, CartIcon, UserIcon, CpuIcon, GpuIcon, BoardIcon,
  RamIcon, StorageIcon, PowerIcon, FanIcon, CaseIcon, MonitorIcon, ShieldIcon, TruckIcon
] as const;

export function KitShowcase() {
  const t = useTranslations("kit");
  const tc = useTranslations("common");
  const tCart = useTranslations("cart");

  const [qty, setQty] = useState(1);
  const [model, setModel] = useState("RTX 4060 Ti 8GB");
  const [phone, setPhone] = useState("0100");
  const [notes, setNotes] = useState("");
  const [gov, setGov] = useState<"alex" | "cairo" | "giza">("alex");
  const [addonSelected, setAddonSelected] = useState(true);
  const [tileCondition, setTileCondition] = useState<"New" | "Used">("Used");
  const [activeTab, setActiveTab] = useState<"specs" | "parts" | "faq">("specs");
  const [sheetEdge, setSheetEdge] = useState<"bottom" | "start" | "center" | null>(null);

  return (
    <div className="min-h-dvh bg-canvas pb-20 text-fg">
      <div className="sticky top-0 z-30 border-b border-line bg-panel/95 py-2.5">
        <div className="shell flex flex-wrap items-center justify-between gap-3">
          <Logo size="sm" />
          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle showLabel />
            <LocaleSwitch />
          </div>
        </div>
      </div>

      <PageHeader title={t("title")} lead={t("lead")} />

      <div className="shell flex flex-col gap-8">
        {/* 1. Brand, Swatches & Diagonal Signature */}
        <Card title={t("sections.brand")}>
          <div className="flex flex-wrap items-center gap-6 pb-2">
            <Logo size="lg" variant="horizontal" />
            <Logo width={44} variant="mark" />
            <Logo size="md" variant="mono" />
            <Badge tone="deal">{t("samples.dealBadge")}</Badge>
          </div>
          <div className="diagonal-divider my-2" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {SWATCHES.map((swatch) => (
              <div key={swatch.name} className="flex flex-col gap-1.5 rounded-sm border border-line bg-panel-raised p-2">
                <span className={`h-10 w-full rounded-sm border ${swatch.sample}`} />
                <span dir="ltr" className="price-num truncate text-[11px] font-bold text-fg">{swatch.name}</span>
              </div>
            ))}
          </div>
        </Card>

        {/* 2. Typography & Prices */}
        <Card title={t("sections.typography")}>
          <div className="flex flex-wrap items-end gap-6">
            <Price amount={24500} size="xl" tone="deal" previousAmount={26000} />
            <Price amount={14200} size="lg" />
            <Price amount={6850} size="md" tone="deal" />
            <Price amount={700} size="sm" />
            <Price amount={9500} size="md" soldOut />
          </div>
        </Card>

        {/* 3. Buttons & Steppers */}
        <Card title={t("sections.buttons")}>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" size="lg" icon={CartIcon}>{t("samples.primaryBtn")}</Button>
            <Button variant="secondary" icon={GpuIcon}>{t("samples.secondaryBtn")}</Button>
            <Button variant="ghost">{t("samples.ghostBtn")}</Button>
            <Button variant="danger" icon={TrashIcon}>{t("samples.dangerBtn")}</Button>
            <Button variant="whatsapp" icon={WhatsAppIcon}>{t("samples.whatsappBtn")}</Button>
            <Button variant="primary" loading>{t("samples.primaryBtn")}</Button>
            <Button variant="primary" disabled>{t("samples.disabledBtn")}</Button>
            <IconButton icon={FilterIcon} label={t("samples.sheetTitle")} variant="secondary" />
            <CopyButton value="MA-4060" label={tc("copy")} copiedLabel={tc("copied")} />
            <QuantityStepper
              value={qty}
              max={5}
              onChange={setQty}
              label={tCart("quantity")}
              decreaseLabel={tCart("decrease")}
              increaseLabel={tCart("increase")}
            />
          </div>
        </Card>

        {/* 4. Fields & Selects */}
        <Card title={t("sections.fields")}>
          <div className="grid gap-4 md:grid-cols-3">
            <Field
              label={t("samples.fieldName")}
              name="kit-model"
              value={model}
              onChange={setModel}
              placeholder={t("samples.fieldPlaceholder")}
              startIcon={SearchIcon}
              ltr
            />
            <Field
              label={t("samples.fieldPhone")}
              name="kit-phone"
              type="number"
              step="1"
              value={phone}
              onChange={setPhone}
              error={t("samples.fieldError")}
              ltr
            />
            <Select
              label={t("samples.selectGovernorate")}
              name="kit-gov"
              value={gov}
              onChange={setGov}
              options={[
                { value: "alex", label: t("samples.govAlex") },
                { value: "cairo", label: t("samples.govCairo") },
                { value: "giza", label: t("samples.govGiza") }
              ]}
            />
            <div className="md:col-span-3">
              <TextArea label={t("samples.fieldNotes")} name="kit-notes" value={notes} onChange={setNotes} rows={2} />
            </div>
          </div>
        </Card>

        {/* 5. Chips, Choice Tiles & Badges */}
        <Card title={t("sections.chipsBadges")}>
          <div className="flex flex-wrap items-center gap-2.5">
            <Chip selected>{t("samples.chipAll")}</Chip>
            <Chip icon={GpuIcon} meta="24">{t("samples.chipGpu")}</Chip>
            <Chip
              selected={addonSelected}
              icon={StorageIcon}
              meta="+ 700"
              onClick={() => setAddonSelected((v) => !v)}
              onRemove={addonSelected ? () => setAddonSelected(false) : undefined}
              removeLabel={tc("close")}
            >
              {t("samples.chipAddon")}
            </Chip>
          </div>
          <div className="grid max-w-md grid-cols-2 gap-3 pt-2">
            <ChoiceTile icon={BoxIcon} label={tc("condition.New")} selected={tileCondition === "New"} onSelect={() => setTileCondition("New")} />
            <ChoiceTile icon={CpuIcon} label={tc("condition.Used")} selected={tileCondition === "Used"} onSelect={() => setTileCondition("Used")} />
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <ConditionBadge condition="New" />
            <ConditionBadge condition="Used" />
            <Badge tone="deal">{t("samples.dealBadge")}</Badge>
            <StatusBadge tone="success">Delivered</StatusBadge>
            <StatusBadge tone="warning">Preparing</StatusBadge>
            <StatusBadge tone="danger">Cancelled</StatusBadge>
            <StatusBadge tone="info">Confirmed</StatusBadge>
            <StockDot available label="In stock" />
            <StockDot available={false} label="Sold out" />
            <WarrantyTag label={t("samples.warrantySample")} />
            <span className="relative inline-flex size-9 items-center justify-center rounded-sm border border-line-strong bg-panel-raised">
              <CartIcon size={18} />
              <CountBadge>3</CountBadge>
            </span>
          </div>
        </Card>

        {/* 6. Cards, Tabs & Sheets */}
        <Card title={t("sections.surfaces")}>
          <Tabs
            ariaLabel={t("sections.surfaces")}
            value={activeTab}
            onChange={setActiveTab}
            items={[
              { value: "specs", label: t("samples.tabSpecs"), icon: CpuIcon },
              { value: "parts", label: t("samples.tabParts"), icon: BoardIcon, count: 3 },
              { value: "faq", label: t("samples.tabFaq"), icon: ShieldIcon }
            ]}
          >
            <p className="m-0 text-sm text-muted">
              {activeTab === "specs" ? t("samples.tabSpecsBody") : activeTab === "parts" ? t("samples.tabPartsBody") : t("samples.tabFaqBody")}
            </p>
          </Tabs>

          <div className="grid gap-4 pt-2 md:grid-cols-2">
            <Card interactive padding="sm" title={t("samples.cardTitle")} icon={GpuIcon}>
              <p className="m-0 text-sm text-muted">{t("samples.cardBody")}</p>
            </Card>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={() => setSheetEdge("bottom")}>{t("samples.openBottomSheet")}</Button>
              <Button variant="secondary" onClick={() => setSheetEdge("start")}>{t("samples.openSideSheet")}</Button>
              <Button variant="secondary" onClick={() => setSheetEdge("center")}>{t("samples.openDialog")}</Button>
            </div>
          </div>
        </Card>

        {/* 7. Skeletons, Empty, Error, Icons & Payment Marks */}
        <Card title={t("sections.states")}>
          <div className="grid gap-4 md:grid-cols-2">
            <EmptyState
              icon={SearchIcon}
              title={t("samples.emptyTitle")}
              help={t("samples.emptyHelp")}
              action={<Button variant="secondary" size="sm">{t("samples.chipAll")}</Button>}
            />
            <ErrorBlock message={t("samples.errorMsg")} retryLabel={t("samples.retry")} onRetry={() => undefined} />
          </div>
          <SkeletonCards count={2} label="Loading preview" />
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {HARDWARE_ICONS.map((Glyph, index) => (
              <span key={index} className="flex size-10 items-center justify-center rounded-sm border border-line bg-panel-raised text-fg">
                <Glyph size={20} />
              </span>
            ))}
          </div>
          <PaymentMarks methods={ALL_PAYMENT_METHODS} className="pt-2" />
        </Card>

        {/* 8. Dual Theme × Dual Direction Matrix */}
        <Card title={t("sections.matrix")}>
          <KitMatrix />
        </Card>
      </div>

      <Sheet
        open={sheetEdge !== null}
        onClose={() => setSheetEdge(null)}
        label={t("samples.sheetTitle")}
        title={t("samples.sheetTitle")}
        closeLabel={tc("close")}
        edge={sheetEdge ?? "bottom"}
        fullHeight={sheetEdge === "start"}
      >
        <div className="flex flex-col gap-4 p-4">
          <p className="m-0 text-sm text-muted">{t("samples.sheetBody")}</p>
          <Button variant="primary" onClick={() => setSheetEdge(null)}>{tc("close")}</Button>
        </div>
      </Sheet>
    </div>
  );
}
