"use client";

import { CheckCircle2, Eye, FileText, Globe, LayoutDashboard, LogOut, Moon, PackageCheck, RefreshCw, ScanBarcode, Search, Store, Sun, Undo2 } from "lucide-react";
import { Activity, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStoreChanges } from "@/lib/use-store-changes";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { BrandLogo } from "@/components/ds/BrandLogo";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { EmptyState } from "@/components/ds/EmptyState";
import { Kbd } from "@/components/ds/Kbd";
import { Price } from "@/components/ds/Price";
import { Skeleton } from "@/components/ds/Skeleton";
import { Spinner } from "@/components/ds/Spinner";
import { TextField } from "@/components/ds/TextField";
import { ICON_STROKE } from "@/components/ds/variants";
import { loginHref } from "@/features/auth/auth-rules";
import { signOut } from "@/features/auth/session-store";
import { useSession } from "@/features/auth/use-session";
import { usePathname, useRouter } from "@/i18n/navigation";
import { formatDateTime, formatEgp } from "@/lib/format";
import { setTheme, useTheme } from "@/lib/use-theme";
import { ADMIN_HOME, isCashierOnly, isStaff } from "../admin-nav";
import { cairoToday } from "../dashboard/dashboard-rules";
import { ToastProvider, useToast } from "../kit/Toast";
import { fetchOrders, setOrderStatus, type Order } from "../orders/orders-api";
import { OrderInvoiceLinks } from "../orders/OrderInvoiceLinks";
import { hasInvoice, orderStatusKey, paymentStatusKey } from "../orders/order-rules";
import { ManualReturnDialog } from "../aftersales/ManualReturnDialog";
import { Pos } from "../pos/Pos";
import { CashierOrderPreview } from "./CashierOrderPreview";
import { isPickupWaiting, LOOKUP_FILTERS, matchesLookupFilter, matchesOrderQuery, sortCashierOrders, todayPosSummary, type LookupFilter } from "./cashier-rules";

type CashierTab = "pos" | "pickup" | "lookup";
const AUTO_REFRESH_MS = 90_000;

interface CashierScreenProps {
  leadSources: string[];
  governorates: { code: string; name: string }[];
}

function statusTone(status: string): BadgeTone {
  switch (status) {
    case "Delivered":
    case "Completed":
      return "success";
    case "Cancelled":
      return "danger";
    case "Preparing":
    case "Confirmed":
      return "brand";
    default:
      return "warning";
  }
}

function CashierContent({ leadSources, governorates }: CashierScreenProps) {
  const t = useTranslations("cashier");
  const tShell = useTranslations("admin.shell");
  const tOrderStatus = useTranslations("admin.orders.statuses");
  const tPaymentStatus = useTranslations("admin.orders.paymentStatuses");
  const locale = useLocale();

  const statusLabel = (status: string) => tOrderStatus(orderStatusKey(status));
  const paymentLabel = (paymentStatus: string) => tPaymentStatus(paymentStatusKey(paymentStatus));
  const router = useRouter();
  const pathname = usePathname();
  const session = useSession();
  const theme = useTheme();
  const toast = useToast();

  const [tab, setTab] = useState<CashierTab>("pos");
  const [lookupFilter, setLookupFilter] = useState<LookupFilter>("active");
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState(false);
  const [query, setQuery] = useState("");
  const [previewOrder, setPreviewOrder] = useState<Order | null>(null);
  const [openingManualReturn, setOpeningManualReturn] = useState(false);
  const [invoiceFor, setInvoiceFor] = useState<string | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const today = cairoToday(new Date());

  const user = session.status === "signedIn" ? session.user : null;
  const permissions = user?.permissions ?? [];
  const roles = user?.roles ?? [];
  const canPos = permissions.includes("Sales.CreatePOS");
  const canViewOrders = permissions.includes("Sales.ViewOrders");
  const showAdminLink = user !== null && !isCashierOnly(roles, permissions) && isStaff(permissions);

  useEffect(() => {
    if (session.status === "signedOut") router.replace(loginHref("/cashier"));
  }, [session.status, router]);

  const orderRequest = useRef({ sequence: 0 });
  const loadOrders = useCallback(async (silent = false) => {
    if (!canViewOrders) return;
    const current = ++orderRequest.current.sequence;
    if (!silent) setLoadingOrders(true);
    setOrdersError(false);
    try {
      const result = await fetchOrders("");
      if (orderRequest.current.sequence === current) setOrders(result);
    } catch {
      if (!silent && orderRequest.current.sequence === current) setOrdersError(true);
    } finally {
      if (orderRequest.current.sequence === current) setLoadingOrders(false);
    }
  }, [canViewOrders]);

  // Alt+1 / Alt+2 / Alt+3 switch the tab without the mouse.
  useEffect(() => {
    const order: CashierTab[] = canViewOrders ? ["pos", "pickup", "lookup"] : ["pos"];
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.repeat || document.querySelector("dialog[open]")) return;
      const next = order[Number(event.code.replace("Digit", "")) - 1];
      if (!next) return;
      event.preventDefault();
      setTab(next);
      if (next !== "pos") void loadOrders();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canViewOrders, loadOrders]);

  useStoreChanges((areas) => {
    if (areas.has("orders")) void loadOrders(true);
  }, !!user && canPos && canViewOrders);

  useEffect(() => {
    if (!user || !canPos || !canViewOrders) return;
    const request = orderRequest.current;
    const initial = window.requestAnimationFrame(() => void loadOrders());
    const interval = window.setInterval(() => {
      if (!document.hidden) void loadOrders(true);
    }, AUTO_REFRESH_MS);
    return () => {
      request.sequence++;
      window.cancelAnimationFrame(initial);
      window.clearInterval(interval);
    };
  }, [user, canPos, canViewOrders, loadOrders]);

  const sortedOrders = useMemo(() => sortCashierOrders(orders), [orders]);
  const pickupWaiting = useMemo(() => sortedOrders.filter(isPickupWaiting), [sortedOrders]);
  const todaySummary = useMemo(() => todayPosSummary(orders, today), [orders, today]);
  const queryMatches = useMemo(() => sortedOrders.filter((order) => matchesOrderQuery(order, query)), [sortedOrders, query]);
  const filterCounts = useMemo(
    () => ({
      active: queryMatches.filter((o) => matchesLookupFilter(o, "active")).length,
      completed: queryMatches.filter((o) => matchesLookupFilter(o, "completed")).length,
      cancelled: queryMatches.filter((o) => matchesLookupFilter(o, "cancelled")).length,
      store: queryMatches.filter((o) => matchesLookupFilter(o, "store")).length,
      all: queryMatches.length
    }),
    [queryMatches]
  );
  const lookupMatches = useMemo(
    () => queryMatches.filter((order) => matchesLookupFilter(order, lookupFilter)),
    [queryMatches, lookupFilter]
  );

  async function confirmHandOver(target: Order) {
    try {
      let version = target.rowVersion;
      let status = target.status;
      if (status === "New") {
        const confirmed = await setOrderStatus(target.id, "Confirmed", null, version);
        version = confirmed.rowVersion;
        status = confirmed.status;
      }
      if (status === "Confirmed") {
        const preparing = await setOrderStatus(target.id, "Preparing", null, version);
        version = preparing.rowVersion;
      }
      await setOrderStatus(target.id, "Delivered", null, version);
      toast(t("pickup.handedOver", { reference: target.reference }));
      await loadOrders(true);
      return true;
    } catch {
      toast(t("pickup.failed"), "error");
      await loadOrders(true);
      return false;
    }
  }

  async function leave() {
    await signOut();
    router.replace("/");
  }

  if (!user) {
    return (
      <div role="status" className="flex min-h-dvh items-center justify-center bg-bg">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!canPos) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16">
        <Alert
          tone="danger"
          title={tShell("forbidden.title")}
          action={
            <Button href="/" variant="outline" size="sm">
              {tShell("forbidden.store")}
            </Button>
          }
        >
          {tShell("forbidden.body")}
        </Alert>
      </main>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <ConfirmDialog
        open={confirmSignOut}
        title={tShell("signOutConfirm.title")}
        description={tShell("signOutConfirm.body")}
        confirmLabel={tShell("signOutConfirm.action")}
        tone="danger"
        onConfirm={leave}
        onClose={() => setConfirmSignOut(false)}
      />

      <CashierOrderPreview
        order={previewOrder ? orders.find((order) => order.id === previewOrder.id) ?? previewOrder : null}
        onClose={() => setPreviewOrder(null)}
        onHandOver={confirmHandOver}
      />

      {openingManualReturn ? (
        <ManualReturnDialog
          onClose={() => setOpeningManualReturn(false)}
          onDone={() => void loadOrders(true)}
        />
      ) : null}

      <header className="lg:sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-border/40 bg-bar px-4 py-3 text-on-bar shadow-sm">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" />
          <Badge tone="brand" appearance="solid">
            {t("badge")}
          </Badge>
        </div>

        <div className="hidden flex-wrap items-center gap-3 text-small lg:flex">
          {canViewOrders ? (
            <>
              <div className="hidden items-center gap-2 rounded-full bg-white/8 px-3 py-1.5 sm:flex">
                <span className="text-on-bar-2">{t("todaySales")}:</span>
                <span className="font-price font-bold tabular-nums text-on-bar">
                  {todaySummary.count} · {formatEgp(todaySummary.total, locale)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTab("pickup")}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-white/8 px-3 py-1.5 text-on-bar transition-all duration-200 ease-standard hover:bg-white/15"
              >
                <PackageCheck className="size-4 text-cyan" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{t("pickupWaiting")}</span>
                <Badge tone={pickupWaiting.length > 0 ? "warning" : "neutral"} appearance="solid">
                  {pickupWaiting.length}
                </Badge>
              </button>
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
          <Button variant="secondary" size="sm" iconStart={Undo2} onClick={() => setOpeningManualReturn(true)}>
            {t("manualReturn")}
          </Button>
          {showAdminLink ? (
            <Button href={ADMIN_HOME} aria-label={t("backToAdmin")} variant="secondary" size="sm" iconStart={LayoutDashboard}>
              <span className="hidden sm:inline">{t("backToAdmin")}</span>
            </Button>
          ) : null}
          <Button href="/" aria-label={tShell("forbidden.store")} variant="secondary" size="sm" iconStart={Store}>
            <span className="hidden sm:inline">{tShell("forbidden.store")}</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="[&>svg]:max-sm:hidden" iconStart={Globe}
            onClick={() => router.replace(pathname, { locale: locale === "ar" ? "en" : "ar" })}
          >
            <span className="font-sans font-semibold">{locale === "ar" ? "English" : "العربية"}</span>
          </Button>
          <button
            type="button"
            aria-label={theme === "dark" ? tShell("menu.light") : tShell("menu.dark")}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="inline-flex size-10 items-center justify-center rounded-xl text-on-bar transition-colors duration-200 ease-standard hover:bg-white/10"
          >
            {theme === "dark" ? (
              <Sun className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            ) : (
              <Moon className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
            )}
          </button>
          <span className="hidden max-w-36 truncate text-small font-medium text-on-bar-2 md:inline">
            {user.fullName || user.email}
          </span>
          <button
            type="button"
            aria-label={tShell("menu.signOut")}
            onClick={() => setConfirmSignOut(true)}
            className="inline-flex size-10 items-center justify-center rounded-xl text-on-bar transition-colors duration-200 ease-standard hover:bg-white/10"
          >
            <LogOut className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </button>
        </div>
      </header>

      <nav aria-label={t("tabsLabel")} className="border-b border-border/70 bg-surface px-4 py-2.5">
        <div role="tablist" className="flex w-full gap-1 sm:inline-flex sm:w-auto sm:flex-wrap sm:gap-1.5 rounded-2xl bg-surface-2/80 p-1">
          {(
            [
              { id: "pos", label: t("tabs.pos"), Icon: ScanBarcode, count: null },
              ...(canViewOrders
                ? [
                    { id: "pickup" as const, label: t("tabs.pickup"), Icon: PackageCheck, count: pickupWaiting.length },
                    { id: "lookup" as const, label: t("tabs.lookup"), Icon: Search, count: null }
                  ]
                : [])
            ] as const
          ).map(({ id, label, Icon, count }) => {
            const active = tab === id;
            const hotkey = id === "pos" ? 1 : id === "pickup" ? 2 : 3;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(id);
                  if (id !== "pos" && canViewOrders) void loadOrders();
                }}
                className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl px-1 text-caption sm:flex-auto sm:gap-2 sm:px-4 sm:text-body font-semibold transition-all duration-200 ease-standard ${
                  active ? "bg-surface text-link shadow-xs ring-1 ring-border/60" : "text-text-2 hover:text-text"
                }`}
              >
                <Icon className="hidden size-5 shrink-0 sm:block" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{label}</span>
                {count !== null && count > 0 ? <Badge tone="warning">{count}</Badge> : null}
                <span className="hidden lg:inline-flex" dir="ltr"><Kbd>Alt+{hotkey}</Kbd></span>
              </button>
            );
          })}
        </div>
      </nav>

      <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 md:p-6">
        <Activity mode={tab === "pos" ? "visible" : "hidden"}>
          <Pos
            key={user.username}
            leadSources={leadSources}
            governorates={governorates}
            onSold={() => void loadOrders()}
            onRecent={canViewOrders ? () => {
              setQuery("");
              setLookupFilter("store");
              setTab("lookup");
              void loadOrders();
            } : undefined}
          />
        </Activity>
        {tab === "pos" ? null : tab === "pickup" ? (
          <div className="mx-auto flex max-w-5xl flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-h2 text-text">{t("pickup.title")}</h1>
              <Button variant="outline" size="sm" iconStart={RefreshCw} onClick={() => void loadOrders()} loading={loadingOrders}>
                {t("refresh")}
              </Button>
            </div>
            {ordersError ? (
              <Alert tone="danger">{t("ordersFailed")}</Alert>
            ) : loadingOrders && orders.length === 0 ? (
              <div className="flex flex-col gap-3">
                <Skeleton variant="row" />
                <Skeleton variant="row" />
                <Skeleton variant="row" />
              </div>
            ) : pickupWaiting.length === 0 ? (
              <div className="rounded-2xl bg-surface shadow-xs ring-1 ring-border/60">
                <EmptyState icon={PackageCheck} title={t("pickup.empty")} />
              </div>
            ) : (
              <ul className="grid gap-4 md:grid-cols-2">
                {pickupWaiting.map((order) => (
                  <li key={order.id} className="flex flex-col gap-3.5 rounded-2xl bg-surface p-5 shadow-xs ring-1 ring-border/60 transition-all duration-200 ease-standard hover:shadow-md hover:ring-primary/40">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-col gap-0.5">
                        <span dir="ltr" className="font-price text-h4 font-bold text-text">
                          {order.reference}
                        </span>
                        <span className="text-body font-medium text-text">{order.customerName}</span>
                        <span dir="ltr" className="font-price text-small text-text-2">
                          {order.phoneNumber}
                        </span>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <Badge tone={statusTone(order.status)}>{statusLabel(order.status)}</Badge>
                        <Badge tone={order.paymentStatus === "Paid" ? "success" : "warning"}>{paymentLabel(order.paymentStatus)}</Badge>
                      </div>
                    </div>
                    {order.items.length > 0 ? (
                      <div className="rounded-sm bg-surface-2 px-3 py-2 text-caption text-text-2">
                        <span dir="auto" className="font-medium text-text">
                          {order.items[0]?.name}
                        </span>
                        {order.items.length > 1 ? (
                          <span dir="ltr" className="ms-2 rounded-xs bg-surface px-1.5 py-0.5 font-price font-semibold text-text-2">
                            +{order.items.length - 1}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between border-t border-border pt-3">
                      <Price amount={order.total} size="md" />
                      <Button variant="primary" size="md" iconStart={CheckCircle2} onClick={() => setPreviewOrder(order)}>
                        {t("pickup.previewAndHandOver")}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="mx-auto flex max-w-5xl flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <TextField
                label={t("lookup.label")}
                placeholder={t("lookup.placeholder")}
                startIcon={Search}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onClear={() => setQuery("")}
                wrapperClassName="w-full max-w-md"
              />
              <Button variant="outline" size="md" iconStart={RefreshCw} onClick={() => void loadOrders()} loading={loadingOrders}>
                {t("refresh")}
              </Button>
            </div>
            <div role="tablist" aria-label={t("lookup.label")} className="flex flex-wrap gap-1.5">
              {LOOKUP_FILTERS.map((filterKey) => {
                const active = lookupFilter === filterKey;
                const count = filterCounts[filterKey];
                return (
                  <button
                    key={filterKey}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setLookupFilter(filterKey)}
                    className={`inline-flex items-center gap-2 rounded-sm border px-3 py-1.5 text-small font-semibold transition-colors ${
                      active
                        ? "border-primary bg-primary text-on-primary"
                        : "border-border bg-surface text-text-2 hover:border-border-strong hover:text-text"
                    }`}
                  >
                    <span>{t(`lookup.filters.${filterKey}`)}</span>
                    <span
                      dir="ltr"
                      className={`rounded-xs px-1.5 py-0.5 font-price text-caption ${
                        active ? "bg-white/20 text-on-primary" : "bg-surface-2 text-text-3"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
            {ordersError ? (
              <Alert tone="danger">{t("ordersFailed")}</Alert>
            ) : lookupMatches.length === 0 ? (
              <div className="rounded-2xl bg-surface shadow-xs ring-1 ring-border/60">
                <EmptyState icon={Search} title={t("lookup.empty")} />
              </div>
            ) : (
              <>
                {/* Mobile (< md): Structured zero-collision cashier order cards */}
                <ul className="m-0 flex list-none flex-col gap-3 p-0 md:hidden">
                  {lookupMatches.map((order) => (
                    <li key={order.id} className="flex flex-col overflow-hidden rounded-2xl bg-surface shadow-xs ring-1 ring-border/70">
                      <div className="flex items-start justify-between gap-3 border-b border-border/70 bg-surface-2/65 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <div dir="ltr" className="font-price text-small font-bold text-text">{order.reference}</div>
                          <div dir="ltr" className="font-price text-caption text-text-3">{formatDateTime(order.createdAtUtc, locale)}</div>
                        </div>
                        <div className="flex shrink-0 flex-wrap justify-end gap-1">
                          <Badge tone={statusTone(order.status)}>{statusLabel(order.status)}</Badge>
                          <Badge tone={order.paymentStatus === "Paid" ? "success" : "neutral"}>{paymentLabel(order.paymentStatus)}</Badge>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <div className="truncate text-small font-semibold text-text">{order.customerName}</div>
                          <div dir="ltr" className="font-price text-caption text-text-3">{order.phoneNumber}</div>
                        </div>
                        <Price amount={order.total} size="sm" className="shrink-0" />
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/70 bg-surface-2/45 px-4 py-2.5">
                        {!isPickupWaiting(order) ? (
                          <Button variant="outline" size="sm" iconStart={Eye} onClick={() => setPreviewOrder(order)}>
                            {t("lookup.preview")}
                          </Button>
                        ) : null}
                        {hasInvoice(order) ? (
                          invoiceFor === order.id ? (
                            <OrderInvoiceLinks order={order} />
                          ) : (
                            <Button variant="outline" size="sm" iconStart={FileText} onClick={() => setInvoiceFor(order.id)}>
                              {t("lookup.invoice")}
                            </Button>
                          )
                        ) : null}
                        {isPickupWaiting(order) ? (
                          <Button variant="primary" size="sm" onClick={() => setPreviewOrder(order)}>
                            {t("pickup.handOver")}
                          </Button>
                        ) : showAdminLink ? (
                          <Button href={`/admin/orders?id=${order.id}`} variant="outline" size="sm">
                            {t("lookup.open")}
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Desktop (>= md): Full cashier lookup table */}
                <div className="hidden overflow-x-auto rounded-2xl bg-surface shadow-xs ring-1 ring-border/60 md:block">
                  <table className="w-full border-collapse text-small">
                    <thead className="border-b border-border bg-surface-2 text-caption text-text-2">
                      <tr>
                        <th className="px-4 py-3 text-start font-semibold">{t("lookup.reference")}</th>
                        <th className="px-4 py-3 text-start font-semibold">{t("lookup.customer")}</th>
                        <th className="px-4 py-3 text-start font-semibold">{t("lookup.status")}</th>
                        <th className="px-4 py-3 text-start font-semibold">{t("lookup.total")}</th>
                        <th className="px-4 py-3 text-start font-semibold">{t("lookup.date")}</th>
                        <th className="px-4 py-3 text-end font-semibold">{t("lookup.action")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {lookupMatches.map((order) => (
                        <tr key={order.id} className="hover:bg-surface-2">
                          <td dir="ltr" className="px-4 py-3 font-price font-semibold text-text">
                            {order.reference}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-text">{order.customerName}</div>
                            <div dir="ltr" className="font-price text-caption text-text-3">
                              {order.phoneNumber}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1.5">
                              <Badge tone={statusTone(order.status)}>{statusLabel(order.status)}</Badge>
                              <Badge tone={order.paymentStatus === "Paid" ? "success" : "neutral"}>{paymentLabel(order.paymentStatus)}</Badge>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Price amount={order.total} size="sm" />
                          </td>
                          <td dir="ltr" className="px-4 py-3 font-price text-caption text-text-3">
                            {formatDateTime(order.createdAtUtc, locale)}
                          </td>
                          <td className="px-4 py-3 text-end">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              {!isPickupWaiting(order) ? (
                                <Button variant="outline" size="sm" iconStart={Eye} onClick={() => setPreviewOrder(order)}>
                                  {t("lookup.preview")}
                                </Button>
                              ) : null}
                              {hasInvoice(order) ? (
                                invoiceFor === order.id ? (
                                  <OrderInvoiceLinks order={order} />
                                ) : (
                                  <Button variant="outline" size="sm" iconStart={FileText} onClick={() => setInvoiceFor(order.id)}>
                                    {t("lookup.invoice")}
                                  </Button>
                                )
                              ) : null}
                              {isPickupWaiting(order) ? (
                                <Button variant="primary" size="sm" onClick={() => setPreviewOrder(order)}>
                                  {t("pickup.handOver")}
                                </Button>
                              ) : showAdminLink ? (
                                <Button href={`/admin/orders?id=${order.id}`} variant="outline" size="sm">
                                  {t("lookup.open")}
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

/** Dedicated full-screen cashier workspace: POS, pickup hand-over, and fast order lookup. */
export function CashierScreen(props: CashierScreenProps) {
  return (
    <ToastProvider>
      <CashierContent {...props} />
    </ToastProvider>
  );
}
