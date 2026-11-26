"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { CartTotalLink } from "@/components/layout/CartTotalLink";
import { LocaleSwitch } from "@/components/layout/LocaleSwitch";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { AccountTopTabs } from "@/components/store/AccountTopTabs";
import { CategoryDirectory, type DirectoryCategory } from "@/components/store/CategoryDirectory";
import { CounterGallery, type GalleryImage } from "@/components/store/CounterGallery";
import { FilterBar } from "@/components/store/FilterBar";
import { FlatItemTile, FlatItemTileSkeleton } from "@/components/store/FlatItemTile";
import { HorizontalBarList } from "@/components/store/HorizontalBarList";
import { InlineNotifyMe } from "@/components/store/InlineNotifyMe";
import { LoadMoreBar } from "@/components/store/LoadMoreBar";
import { OrderTimeline } from "@/components/store/OrderTimeline";
import { PriceTagRow, PriceTagRowSkeleton } from "@/components/store/PriceTagRow";
import { Ticket } from "@/components/store/Ticket";
import { Badge } from "@/components/ui/Badge";
import { BreadcrumbLine } from "@/components/ui/BreadcrumbLine";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { ChoiceCheckboxRow, ChoiceRadioRow, ChoiceRow } from "@/components/ui/ChoiceRow";
import { ConditionBadge } from "@/components/ui/ConditionBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CopyButton } from "@/components/ui/CopyButton";
import { CountBadge } from "@/components/ui/CountBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBlock } from "@/components/ui/ErrorBlock";
import { Field, TextArea } from "@/components/ui/Field";
import {
  BellIcon, BoardIcon, CartIcon, CaseIcon, CpuIcon, FanIcon, FilterIcon, GpuIcon, GridIcon,
  HomeIcon, MonitorIcon, PowerIcon, RamIcon, SearchIcon, ShieldIcon, StorageIcon, TrashIcon, TruckIcon, UserIcon, WhatsAppIcon
} from "@/components/ui/icons";
import { InlineConfirm } from "@/components/ui/InlineConfirm";
import { Logo } from "@/components/ui/Logo";
import { PageHeader } from "@/components/ui/PageHeader";
import { ALL_PAYMENT_METHODS } from "@/components/ui/payment-marks-rules";
import { PaymentMarks } from "@/components/ui/PaymentMarks";
import { Price } from "@/components/ui/Price";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { Select } from "@/components/ui/Select";
import { Sheet } from "@/components/ui/Sheet";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { StockDot } from "@/components/ui/StockDot";
import { Tabs } from "@/components/ui/Tabs";
import { ToastBar } from "@/components/ui/ToastBar";
import { CartProvider } from "@/features/cart/cart-context";
import { NotificationPanelContent } from "@/features/notifications/NotificationBell";
import { KitMatrix } from "./KitMatrix";

const SWATCHES = [
  { name: "--canvas (#03080F)", sample: "bg-canvas border-line-strong" },
  { name: "--panel (#0A1422)", sample: "bg-panel border-line-strong" },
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

function hardwareSvgDataUrl(label: string, accent: string, detail: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480" fill="none">
    <rect width="480" height="480" fill="#0A1422"/>
    <rect x="44" y="96" width="392" height="248" rx="10" fill="#101E33" stroke="${accent}" stroke-width="6"/>
    <circle cx="152" cy="220" r="68" fill="#03080F" stroke="#233A57" stroke-width="5"/>
    <circle cx="328" cy="220" r="68" fill="#03080F" stroke="#233A57" stroke-width="5"/>
    <path d="M122 190L182 250M182 190L122 250M298 190L358 250M358 190L298 250" stroke="${accent}" stroke-width="5"/>
    <path d="M44 376H436" stroke="#16263A" stroke-width="3"/>
    <text x="52" y="418" fill="#E8F1FB" font-family="Montserrat, sans-serif" font-weight="900" font-size="26">${label}</text>
    <text x="52" y="446" fill="#86DCFF" font-family="Montserrat, sans-serif" font-weight="700" font-size="16">${detail}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const DEMO_PHOTOS = {
  gpu4060: hardwareSvgDataUrl("RTX 4060 8GB", "#1B8FFF", "PCIe 4.0 · 8GB GDDR6"),
  gpu3060ti: hardwareSvgDataUrl("RTX 3060 Ti", "#86DCFF", "8GB GDDR6 · Dual Fan"),
  cpu5600: hardwareSvgDataUrl("RYZEN 5 5600", "#1B8FFF", "6C / 12T · AM4"),
  ssdNvme: hardwareSvgDataUrl("NVMe M.2 1TB", "#86DCFF", "PCIe Gen4 · 5000 MB/s")
};

const GALLERY_IMAGES: readonly GalleryImage[] = [
  { src: DEMO_PHOTOS.gpu4060, alt: "MSI GeForce RTX 4060 Front" },
  { src: DEMO_PHOTOS.gpu3060ti, alt: "MSI GeForce RTX 4060 Dual Fans" },
  { src: DEMO_PHOTOS.cpu5600, alt: "Backplate & Heatsink" },
  { src: DEMO_PHOTOS.ssdNvme, alt: "DisplayPort & HDMI Outputs" }
];

const DEMO_CATEGORIES: readonly DirectoryCategory[] = [
  {
    id: "cat-gpu",
    name: "كروت الشاشة",
    nameEn: "Graphics Cards",
    slug: "gpus",
    availableCount: 38,
    children: [
      { id: "cat-nv", name: "NVIDIA GeForce", nameEn: "NVIDIA GeForce", slug: "nvidia", availableCount: 24, children: [] },
      { id: "cat-amd", name: "AMD Radeon", nameEn: "AMD Radeon", slug: "radeon", availableCount: 14, children: [] }
    ]
  },
  {
    id: "cat-cpu",
    name: "المعالجات واللوحات الأم",
    nameEn: "Processors & Boards",
    slug: "cpus",
    availableCount: 29,
    children: [
      { id: "cat-ryzen", name: "AMD Ryzen", nameEn: "AMD Ryzen", slug: "ryzen", availableCount: 19, children: [] },
      { id: "cat-intel", name: "Intel Core", nameEn: "Intel Core", slug: "intel", availableCount: 10, children: [] }
    ]
  },
  {
    id: "cat-storage",
    name: "التخزين والذاكرة",
    nameEn: "Memory & Storage",
    slug: "storage",
    children: [
      { id: "cat-ssd", name: "وحدات NVMe M.2", nameEn: "NVMe M.2 SSDs", slug: "nvme", children: [] },
      { id: "cat-ram", name: "رامات DDR4 / DDR5", nameEn: "DDR4 / DDR5 RAM", slug: "ram", children: [] }
    ]
  }
];

const DEMO_NOW = new Date("2026-11-26T12:00:00Z");

const DEMO_NOTIFICATION_FEED: Schemas["CustomerNotificationFeed"] = {
  unreadCount: 2,
  items: [
    {
      id: "n-1",
      kind: "OrderStatus",
      subject: "#ORD-2084",
      status: "Shipped",
      target: "ORD-2084",
      read: false,
      createdAtUtc: "2026-11-26T09:15:00Z"
    },
    {
      id: "n-2",
      kind: "BackInStock",
      subject: "SAPPHIRE PULSE RX 6700 XT 12GB",
      status: null,
      target: "rx-6700-xt",
      read: false,
      createdAtUtc: "2026-11-25T17:40:00Z"
    },
    {
      id: "n-3",
      kind: "RequestReply",
      subject: "REQ-0419",
      status: null,
      target: "REQ-0419",
      read: true,
      createdAtUtc: "2026-11-19T14:10:00Z"
    }
  ]
};

export function KitShowcase() {
  return (
    <CartProvider>
      <KitShowcaseContent />
    </CartProvider>
  );
}

function KitShowcaseContent() {
  const t = useTranslations("kit");
  const tc = useTranslations("common");
  const tCart = useTranslations("cart");
  const tCatalog = useTranslations("catalog");
  const tAccount = useTranslations("account");

  const [qty, setQty] = useState(1);
  const [model, setModel] = useState("RTX 4060 Ti 8GB");
  const [phone, setPhone] = useState("0100");
  const [notes, setNotes] = useState("");
  const [fulfilment, setFulfilment] = useState<"ship" | "pickup">("ship");
  const [gov, setGov] = useState("alex");
  const [purchaseContext, setPurchaseContext] = useState<"build" | "board" | "alone">("build");
  const [assemblyChecked, setAssemblyChecked] = useState(true);
  const [chipSelected, setChipSelected] = useState(true);

  const [addonSsd, setAddonSsd] = useState(true);
  const [addonRam, setAddonRam] = useState(false);

  const [filterCond, setFilterCond] = useState<"All" | "New" | "Used">("Used");
  const [filterStockOnly, setFilterStockOnly] = useState(true);
  const [sortBy, setSortBy] = useState<"newest" | "price_asc" | "price_desc">("price_asc");

  const [activeTab, setActiveTab] = useState<"specs" | "parts" | "policy">("specs");
  const [liveToastOpen, setLiveToastOpen] = useState(false);
  const [bellPreviewOpen, setBellPreviewOpen] = useState(false);
  const [demoFeed, setDemoFeed] = useState(DEMO_NOTIFICATION_FEED);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  function markAllDemoRead() {
    setDemoFeed((prev) => ({
      unreadCount: 0,
      items: prev.items.map((item) => ({ ...item, read: true }))
    }));
  }

  function markOneDemoRead(id: string) {
    setDemoFeed((prev) => {
      const items = prev.items.map((item) => (item.id === id ? { ...item, read: true } : item));
      return {
        unreadCount: items.filter((item) => !item.read).length,
        items
      };
    });
  }

  const bundleTotal = 8950 + (addonSsd ? 700 : 0) + (addonRam ? 1350 : 0);

  const activeFilterPills = [
    ...(filterCond !== "All"
      ? [{ id: "cond", label: tc(`condition.${filterCond}`), onRemove: () => setFilterCond("All") }]
      : []),
    ...(filterStockOnly
      ? [{ id: "stock", label: tCatalog("filters.inStock"), onRemove: () => setFilterStockOnly(false) }]
      : [])
  ];

  return (
    <div className="min-h-dvh bg-canvas pb-24 text-fg">
      <div className="sticky top-0 z-30 border-b border-line bg-panel py-2.5">
        <div className="shell flex flex-wrap items-center justify-between gap-3">
          <Logo size="sm" />
          <div className="flex flex-wrap items-center gap-2">
            <ButtonLink href="/kit/pages" variant="secondary" size="sm">
              {t("samples.openPagesPreview")}
            </ButtonLink>
            <CartTotalLink />
            <ThemeToggle showLabel />
            <LocaleSwitch />
          </div>
        </div>
      </div>

      <PageHeader
        breadcrumb={[
          { label: t("samples.breadcrumbHome"), href: "/kit" },
          { label: t("samples.breadcrumbCat"), href: "/kit" },
          { label: t("samples.breadcrumbItem") }
        ]}
        breadcrumbLabel={tCatalog("breadcrumb")}
        title={t("title")}
        lead={t("lead")}
      />

      <div className="shell flex flex-col gap-8">
        {/* 1. Brand Identity, Radius Scale (6 / 12 / 20) & 45° Diagonal Geometry */}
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
                <span dir="ltr" className="price-num truncate text-[11px] font-bold text-fg">
                  {swatch.name}
                </span>
              </div>
            ))}
          </div>
          <div className="grid gap-3 pt-2 sm:grid-cols-3">
            <div className="rounded-sm border-2 border-line-strong bg-panel-raised px-3.5 py-2.5 text-xs font-bold">
              <span dir="ltr" className="price-num text-blue-text">6 px</span> · Controls (`--radius-sm`)
            </div>
            <div className="rounded-md border-2 border-line-strong bg-panel-raised px-3.5 py-2.5 text-xs font-bold">
              <span dir="ltr" className="price-num text-blue-text">12 px</span> · Surfaces (`--radius-md`)
            </div>
            <div className="rounded-lg border-2 border-line-strong bg-panel-raised px-3.5 py-2.5 text-xs font-bold">
              <span dir="ltr" className="price-num text-blue-text">20 px</span> · Sheets (`--radius-lg`)
            </div>
          </div>
        </Card>

        {/* 2. Rectangular Buttons (44px), Square Icon Buttons (40px) & Quantity [- n +] */}
        <Card title={t("sections.buttons")}>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" icon={CartIcon}>
              {t("samples.primaryBtn")}
            </Button>
            <Button variant="secondary" icon={GpuIcon}>
              {t("samples.secondaryBtn")}
            </Button>
            <Button variant="tertiary">{t("samples.tertiaryBtn")}</Button>
            <Button variant="danger" icon={TrashIcon}>
              {t("samples.dangerBtn")}
            </Button>
            <Button variant="whatsapp" icon={WhatsAppIcon}>
              {t("samples.whatsappBtn")}
            </Button>
            <Button variant="primary" loading>
              {t("samples.primaryBtn")}
            </Button>
            <Button variant="primary" disabled>
              {t("samples.disabledBtn")}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3">
            <IconButton icon={FilterIcon} label={t("samples.sheetTitle")} variant="secondary" />
            <IconButton icon={BellIcon} label={t("samples.bellTrigger")} variant="secondary" onClick={() => setBellPreviewOpen(true)} />
            <CopyButton value="mohamedali@instapay" label={tc("copy")} copiedLabel={tc("copied")} />
            <QuantityStepper
              value={qty}
              max={9}
              onChange={setQty}
              label={tCart("quantity")}
              decreaseLabel={tCart("decrease")}
              increaseLabel={tCart("increase")}
            />
          </div>
        </Card>

        {/* 3. Filled Fields, Square-Tick ChoiceRows & Full-Screen Mobile Selects */}
        <Card title={t("sections.fieldsChoices")}>
          <div className="grid gap-4 md:grid-cols-2">
            <Field
              label={t("samples.fieldName")}
              name="kit-model"
              value={model}
              onChange={setModel}
              placeholder={t("samples.fieldPlaceholder")}
              hint={t("samples.fieldHint")}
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
              label={t("samples.selectShort")}
              name="kit-fulfilment"
              value={fulfilment}
              onChange={setFulfilment}
              options={[
                { value: "ship", label: t("samples.deliveryShip") },
                { value: "pickup", label: t("samples.deliveryPickup") }
              ]}
            />
            <Select
              label={t("samples.selectGovernorate")}
              name="kit-gov"
              value={gov}
              onChange={setGov}
              options={[
                { value: "alex", label: t("samples.govAlex") },
                { value: "cairo", label: t("samples.govCairo") },
                { value: "giza", label: t("samples.govGiza") },
                { value: "dakahlia", label: t("samples.govDakahlia") },
                { value: "sharqia", label: t("samples.govSharqia") },
                { value: "gharbia", label: t("samples.govGharbia") },
                { value: "beheira", label: t("samples.govBeheira") },
                { value: "assiut", label: t("samples.govAssiut") }
              ]}
            />
            <div className="md:col-span-2">
              <TextArea label={t("samples.fieldNotes")} name="kit-notes" value={notes} onChange={setNotes} rows={2} />
            </div>
          </div>

          <div className="grid gap-4 border-t border-line pt-4 md:grid-cols-2">
            <div role="radiogroup" aria-label={t("samples.choiceGroupLabel")} className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-muted">{t("samples.choiceGroupLabel")}</span>
              <ChoiceRadioRow
                name="kit-context"
                value="build"
                label={t("samples.choiceBuild")}
                note={t("samples.choiceBuildNote")}
                meta="15,800 EGP"
                selected={purchaseContext === "build"}
                onSelect={() => setPurchaseContext("build")}
              />
              <ChoiceRadioRow
                name="kit-context"
                value="board"
                label={t("samples.choiceBoard")}
                meta="16,100 EGP"
                selected={purchaseContext === "board"}
                onSelect={() => setPurchaseContext("board")}
              />
              <ChoiceRadioRow
                name="kit-context"
                value="alone"
                label={t("samples.choiceAlone")}
                meta="16,400 EGP"
                selected={purchaseContext === "alone"}
                onSelect={() => setPurchaseContext("alone")}
              />
            </div>

            <div className="flex flex-col justify-between gap-4">
              <div className="flex flex-col gap-2">
                <ChoiceCheckboxRow
                  name="kit-assembly"
                  label={t("samples.checkboxAssembly")}
                  selected={assemblyChecked}
                  onChange={setAssemblyChecked}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Chip selected>{t("samples.chipAll")}</Chip>
                <Chip icon={GpuIcon} meta="38">
                  {t("samples.chipGpu")}
                </Chip>
                <Chip
                  selected={chipSelected}
                  icon={StorageIcon}
                  onClick={() => setChipSelected((v) => !v)}
                  onRemove={chipSelected ? () => setChipSelected(false) : undefined}
                  removeLabel={tc("close")}
                >
                  {t("samples.chipAddon")}
                </Chip>
              </div>
            </div>
          </div>
        </Card>

        {/* 4. 45° Cut Tags, Square Order States, Tabular Prices & Payment Marks */}
        <Card title={t("sections.tagsPrices")}>
          <div className="flex flex-wrap items-center gap-3">
            <ConditionBadge condition="New" />
            <ConditionBadge condition="Used" />
            <Badge tone="deal">{t("samples.dealBadge")}</Badge>
            <Badge tone="primary">PCIe 4.0</Badge>
            <Badge tone="neutral">AM4</Badge>
          </div>

          <div className="flex flex-wrap items-center gap-5 border-t border-line pt-3">
            <StatusBadge tone="info">{t("samples.statusConfirmed")}</StatusBadge>
            <StatusBadge tone="warning">{t("samples.statusPreparing")}</StatusBadge>
            <StatusBadge tone="success">{t("samples.statusDelivered")}</StatusBadge>
            <StatusBadge tone="danger">{t("samples.statusCancelled")}</StatusBadge>
            <StockDot available label={t("samples.statusDelivered")} />
            <span className="relative inline-flex size-10 items-center justify-center rounded-sm border-2 border-line-strong bg-panel-raised">
              <BellIcon size={18} />
              <CountBadge>3</CountBadge>
            </span>
          </div>

          <div className="flex flex-wrap items-end gap-6 border-t border-line pt-3">
            <Price amount={24500} size="xl" tone="deal" previousAmount={26200} />
            <Price amount={14200} size="lg" />
            <Price amount={6850} size="md" tone="deal" />
            <Price amount={700} size="sm" />
            <Price amount={9500} size="md" soldOut />
          </div>

          <div className="border-t border-line pt-3">
            <PaymentMarks methods={ALL_PAYMENT_METHODS} />
          </div>
        </Card>

        {/* 5. Filter Bar, Bundle Tickets (with InlineNotifyMe), Price-Tag Rows, Flat Grid & Counter Gallery */}
        <Card title={t("sections.counterStore")}>
          <FilterBar
            groups={[
              {
                id: "condition",
                label: tCatalog("filters.condition"),
                activeCount: filterCond === "All" ? 0 : 1,
                content: (
                  <div className="flex flex-col gap-1.5">
                    <ChoiceRow label={tCatalog("all")} selected={filterCond === "All"} onSelect={() => setFilterCond("All")} />
                    <ChoiceRow label={tc("condition.New")} selected={filterCond === "New"} onSelect={() => setFilterCond("New")} />
                    <ChoiceRow label={tc("condition.Used")} selected={filterCond === "Used"} onSelect={() => setFilterCond("Used")} />
                  </div>
                )
              },
              {
                id: "stock",
                label: tCatalog("filters.availability"),
                activeCount: filterStockOnly ? 1 : 0,
                content: (
                  <ChoiceCheckboxRow
                    label={tCatalog("filters.inStock")}
                    selected={filterStockOnly}
                    onChange={setFilterStockOnly}
                  />
                )
              }
            ]}
            activePills={activeFilterPills}
            onClearAll={() => {
              setFilterCond("All");
              setFilterStockOnly(false);
            }}
            resultCountText={tCatalog("resultCount", { count: 310 })}
            sortLabel={tCatalog("sort.label")}
            sortValue={sortBy}
            onSortChange={(next) => setSortBy(next as typeof sortBy)}
            sortOptions={[
              { value: "newest", label: tCatalog("sort.newest") },
              { value: "price_asc", label: tCatalog("sort.price_asc") },
              { value: "price_desc", label: tCatalog("sort.price_desc") }
            ]}
          />

          {/* Tickets: Active Bundle Offer + Sold-Out Ticket with InlineNotifyMe */}
          <div className="grid gap-5 pt-2 lg:grid-cols-2">
            <Ticket
              featured
              title={t("samples.ticketBundleTitle")}
              tag={t("samples.dealBadge")}
              parts={[
                { name: "AMD Ryzen 5 5600 (6C/12T)", condition: "Used" },
                { name: "GIGABYTE B550M DS3H AC", condition: "New" },
                { name: "DeepCool AG400 Tower Cooler", condition: "New" }
              ]}
              addonsLabel={t("samples.ticketAddonsLabel")}
              addons={[
                { id: "ssd", name: t("samples.ticketAddonSsd"), price: 700, selected: addonSsd, onToggle: () => setAddonSsd((v) => !v) },
                { id: "ram", name: t("samples.ticketAddonRam"), price: 1350, selected: addonRam, onToggle: () => setAddonRam((v) => !v) }
              ]}
              total={bundleTotal}
              previousTotal={9800 + (addonSsd ? 700 : 0) + (addonRam ? 1350 : 0)}
              totalLabel={t("samples.ticketTotalLabel")}
              actions={
                <Button variant="primary" icon={CartIcon}>
                  {t("samples.primaryBtn")}
                </Button>
              }
            />

            <Ticket
              title={t("samples.ticketSoldOutTitle")}
              total={13900}
              soldOut
              actions={
                <div className="w-full">
                  <InlineNotifyMe target={{ modelName: "RX 6700 XT 12GB" }} demoOnly />
                </div>
              }
            >
              <p className="m-0 text-xs leading-5 text-muted">{t("samples.ticketSoldOutNote")}</p>
            </Ticket>
          </div>

          {/* Phone / List Price-Tag Rows */}
          <div className="flex flex-col border-t border-line pt-3">
            <PriceTagRow
              href="/kit"
              name="MSI GeForce RTX 4060 VENTUS 2X BLACK 8GB OC"
              condition="New"
              price={16400}
              previousPrice={17200}
              deal
              imageSrc={DEMO_PHOTOS.gpu4060}
              onAdd={() => setLiveToastOpen(true)}
            />
            <PriceTagRow
              href="/kit"
              name="EVGA GeForce RTX 3060 Ti FTW3 ULTRA GAMING 8GB"
              condition="Used"
              price={12800}
              imageSrc={DEMO_PHOTOS.gpu3060ti}
              onAdd={() => setLiveToastOpen(true)}
            />
            <PriceTagRow
              href="/kit"
              name="SAPPHIRE PULSE Radeon RX 6700 XT 12GB GDDR6"
              condition="Used"
              price={13900}
              soldOut
              imageSrc={DEMO_PHOTOS.cpu5600}
            />
          </div>

          {/* Desktop Boxless Flat Item Grid + LoadMoreBar */}
          <div className="border-t border-line pt-4">
            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4">
              <FlatItemTile
                href="/kit"
                name="MSI GeForce RTX 4060 VENTUS 2X 8GB OC"
                condition="New"
                price={16400}
                previousPrice={17200}
                deal
                imageSrc={DEMO_PHOTOS.gpu4060}
                onAdd={() => setLiveToastOpen(true)}
              />
              <FlatItemTile
                href="/kit"
                name="EVGA GeForce RTX 3060 Ti FTW3 ULTRA 8GB"
                condition="Used"
                price={12800}
                imageSrc={DEMO_PHOTOS.gpu3060ti}
                onAdd={() => setLiveToastOpen(true)}
              />
              <FlatItemTile
                href="/kit"
                name="AMD Ryzen 5 5600 6-Core AM4 Processor"
                condition="Used"
                price={4650}
                imageSrc={DEMO_PHOTOS.cpu5600}
                onAdd={() => setLiveToastOpen(true)}
              />
              <FlatItemTile
                href="/kit"
                name="Lexar NM790 1TB PCIe Gen4 NVMe M.2 SSD"
                condition="New"
                price={3450}
                soldOut
                imageSrc={DEMO_PHOTOS.ssdNvme}
              />
            </div>
            <LoadMoreBar shown={24} total={310} label={t("samples.loadMore")} onLoadMore={() => undefined} />
          </div>

          {/* Counter Product Gallery + Category Directory */}
          <div className="grid gap-6 border-t border-line pt-4 lg:grid-cols-2">
            <CounterGallery images={GALLERY_IMAGES} />
            <CategoryDirectory categories={DEMO_CATEGORIES} className="sm:grid-cols-2 lg:grid-cols-2" />
          </div>
        </Card>

        {/* 6. Breadcrumb Line, Diagonal Tabs, Bottom Toast, Bell Panel, Confirm & Sheet */}
        <Card title={t("sections.overlaysNav")}>
          <BreadcrumbLine
            items={[
              { label: t("samples.breadcrumbHome"), href: "/kit" },
              { label: t("samples.breadcrumbCat"), href: "/kit" },
              { label: t("samples.breadcrumbItem") }
            ]}
          />

          <Tabs
            ariaLabel={t("sections.overlaysNav")}
            value={activeTab}
            onChange={setActiveTab}
            items={[
              { value: "specs", label: t("samples.tabSpecs") },
              { value: "parts", label: t("samples.tabParts"), count: 3 },
              { value: "policy", label: t("samples.tabPolicy") }
            ]}
          >
            <p className="m-0 text-sm text-muted">
              {activeTab === "specs"
                ? t("samples.tabSpecsBody")
                : activeTab === "parts"
                  ? t("samples.tabPartsBody")
                  : t("samples.tabPolicyBody")}
            </p>
          </Tabs>

          <AccountTopTabs
            ariaLabel={tAccount("navLabel")}
            items={[
              { key: "kit", href: "/kit", label: tAccount("overviewTab"), exact: true },
              { key: "orders", href: "/account", label: tAccount("nav.orders"), exact: true },
              { key: "invoices", href: "/account/invoices", label: tAccount("nav.invoices") },
              { key: "profile", href: "/account/profile", label: tAccount("nav.profile") }
            ]}
          />

          {/* Inline Toast preview + Live Triggers */}
          <div className="flex flex-col gap-3 border-t border-line pt-3">
            <ToastBar
              open
              inlinePreview
              tone="deal"
              message={t("samples.toastPreviewMsg")}
              actionLabel={tCart("viewCart")}
              actionHref="/cart"
              onDismiss={() => undefined}
            />
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="secondary" size="sm" onClick={() => setLiveToastOpen(true)}>
                {t("samples.toastTrigger")}
              </Button>
              <Button variant="secondary" size="sm" icon={BellIcon} onClick={() => setBellPreviewOpen(true)}>
                {t("samples.bellTrigger")}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setSheetOpen(true)}>
                {t("samples.openSheet")}
              </Button>
              <InlineConfirm
                label={t("samples.inlineConfirmLabel")}
                questionLabel={tAccount("state.sureShort")}
                yesLabel={tAccount("state.yes")}
                noLabel={tAccount("state.no")}
                onConfirm={() => setLiveToastOpen(true)}
              />
              <Button variant="danger" size="sm" onClick={() => setConfirmOpen(true)}>
                {t("samples.destructiveTrigger")}
              </Button>
            </div>
          </div>

          {/* Embedded Notification Panel Preview */}
          <div className="h-[340px] overflow-hidden rounded-md border-2 border-line-strong bg-panel">
            <NotificationPanelContent
              feed={demoFeed}
              failed={false}
              now={DEMO_NOW}
              closeLabel={tc("close")}
              onClose={() => undefined}
              onMarkAllRead={markAllDemoRead}
              onOpenEntry={(entry) => markOneDemoRead(entry.id)}
              onRetry={() => undefined}
            />
          </div>
        </Card>

        {/* 7. One-Line Empty/Error, Row Skeletons, Square Order Timeline & Horizontal Bars */}
        <Card title={t("sections.statesCharts")}>
          <div className="flex flex-col gap-3">
            <EmptyState
              title={t("samples.emptyTitle")}
              help={t("samples.emptyHelp")}
              action={
                <Button variant="secondary" size="sm">
                  {t("samples.chipAll")}
                </Button>
              }
            />
            <ErrorBlock message={t("samples.errorMsg")} retryLabel={t("samples.retry")} onRetry={() => undefined} />
          </div>

          <div className="grid gap-6 border-t border-line pt-4 lg:grid-cols-2">
            <div>
              <PriceTagRowSkeleton count={2} />
            </div>
            <div>
              <FlatItemTileSkeleton count={2} />
            </div>
          </div>

          <div className="grid gap-6 border-t border-line pt-4 md:grid-cols-2">
            <div className="flex flex-col gap-3">
              <b className="text-xs font-extrabold text-muted">{t("samples.timelineHeading")}</b>
              <OrderTimeline
                steps={[
                  { key: "Confirmed", label: t("samples.statusConfirmed"), state: "done", timestamp: "2026-11-25 · 14:20" },
                  { key: "Preparing", label: t("samples.statusPreparing"), state: "current", timestamp: "2026-11-26 · 10:05" },
                  { key: "Delivered", label: t("samples.statusDelivered"), state: "upcoming" }
                ]}
              />
            </div>

            <div className="flex flex-col gap-3">
              <b className="text-xs font-extrabold text-muted">{t("samples.barsHeading")}</b>
              <HorizontalBarList
                items={[
                  { key: "gpu", label: "Graphics Cards (GPUs)", value: 184000, formattedValue: "184,000 EGP", tone: "cyan" },
                  { key: "bundles", label: "Board + CPU Bundles", value: 132500, formattedValue: "132,500 EGP", tone: "blue" },
                  { key: "builds", label: "Ready PC Builds", value: 96000, formattedValue: "96,000 EGP", tone: "blue" },
                  { key: "storage", label: "NVMe & RAM", value: 44200, formattedValue: "44,200 EGP", tone: "muted" }
                ]}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            {HARDWARE_ICONS.map((Glyph, index) => (
              <span key={index} className="flex size-10 items-center justify-center rounded-sm border border-line bg-panel-raised text-fg">
                <Glyph size={20} />
              </span>
            ))}
          </div>
        </Card>

        {/* 8. Dual Theme × Dual Direction Matrix */}
        <Card title={t("sections.matrix")}>
          <KitMatrix />
        </Card>
      </div>

      {/* Live Overlays */}
      <ToastBar
        open={liveToastOpen}
        tone="deal"
        message={t("samples.toastPreviewMsg")}
        actionLabel={t("samples.toastUndo")}
        onAction={() => setLiveToastOpen(false)}
        onDismiss={() => setLiveToastOpen(false)}
      />

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => setConfirmOpen(false)}
        title={t("samples.destructiveTitle")}
        body={t("samples.destructiveBody")}
        confirmLabel={t("samples.dangerBtn")}
        cancelLabel={tc("close")}
      />

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        label={t("samples.sheetTitle")}
        title={t("samples.sheetTitle")}
        closeLabel={tc("close")}
        edge="end"
        footer={
          <Button variant="primary" className="w-full" onClick={() => setSheetOpen(false)}>
            {t("samples.sheetApply")}
          </Button>
        }
      >
        <div className="flex flex-col gap-3 p-4">
          <p className="m-0 text-sm text-muted">{t("samples.sheetBody")}</p>
          <ChoiceRow label={tc("condition.New")} selected={filterCond === "New"} onSelect={() => setFilterCond("New")} />
          <ChoiceRow label={tc("condition.Used")} selected={filterCond === "Used"} onSelect={() => setFilterCond("Used")} />
        </div>
      </Sheet>

      <Sheet
        open={bellPreviewOpen}
        onClose={() => setBellPreviewOpen(false)}
        label={t("samples.bellTrigger")}
        edge="end"
        fullHeight
        wide
      >
        <NotificationPanelContent
          feed={demoFeed}
          failed={false}
          now={DEMO_NOW}
          closeLabel={tc("close")}
          onClose={() => setBellPreviewOpen(false)}
          onMarkAllRead={markAllDemoRead}
          onOpenEntry={(entry) => {
            markOneDemoRead(entry.id);
            setBellPreviewOpen(false);
          }}
          onRetry={() => undefined}
        />
      </Sheet>
    </div>
  );
}
