"use client";

import {
  Banknote,
  Boxes,
  ClipboardCheck,
  FileSpreadsheet,
  Image as ImageIcon,
  Inbox,
  Layers,
  Plus,
  Receipt,
  RotateCcw,
  ScanBarcode,
  ShoppingBag,
  Tag,
  WalletCards,
  type LucideIcon
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { DropdownMenu, type MenuItem } from "@/components/ds/DropdownMenu";
import { CASHIER_HOME } from "./admin-nav";

type QuickGroupKey = "sales" | "stock" | "finance" | "marketing";
type QuickActionKey =
  | "sale" | "orders" | "returns" | "requests"
  | "receive" | "stocktake" | "builds" | "stockImport"
  | "expense" | "payroll" | "accounts"
  | "banners" | "offers";

interface QuickGroupSpec {
  key: QuickGroupKey;
  actions: readonly {
    id: QuickActionKey;
    permission: string;
    icon: LucideIcon;
    href: string;
  }[];
}

const GROUPS: readonly QuickGroupSpec[] = [
  {
    key: "sales",
    actions: [
      { id: "sale", permission: "Sales.CreatePOS", icon: ScanBarcode, href: CASHIER_HOME },
      { id: "orders", permission: "Sales.ViewOrders", icon: ShoppingBag, href: "/admin/orders" },
      { id: "returns", permission: "Sales.ViewOrders", icon: RotateCcw, href: "/admin/returns" },
      { id: "requests", permission: "Requests.View", icon: Inbox, href: "/admin/requests" }
    ]
  },
  {
    key: "stock",
    actions: [
      { id: "receive", permission: "Purchasing.ReceiveGoods", icon: Boxes, href: "/admin/purchases/new" },
      { id: "stocktake", permission: "Inventory.View", icon: ClipboardCheck, href: "/admin/stocktake" },
      { id: "builds", permission: "Catalog.ManageProducts", icon: Layers, href: "/admin/builds" },
      { id: "stockImport", permission: "Purchasing.ReceiveGoods", icon: FileSpreadsheet, href: "/admin/stock/import" }
    ]
  },
  {
    key: "finance",
    actions: [
      { id: "expense", permission: "Finance.ManageExpenses", icon: Receipt, href: "/admin/expenses#new-expense" },
      { id: "payroll", permission: "Finance.ManageExpenses", icon: Banknote, href: "/admin/payroll" },
      { id: "accounts", permission: "Finance.ViewVaults", icon: WalletCards, href: "/admin/accounts" }
    ]
  },
  {
    key: "marketing",
    actions: [
      { id: "banners", permission: "System.StoreSettings", icon: ImageIcon, href: "/admin/banners" },
      { id: "offers", permission: "System.StoreSettings", icon: Tag, href: "/admin/offers" }
    ]
  }
];

/** Grouped Quick Actions menu in the admin top bar, filtered strictly by the staff member's permissions. */
export function QuickCreate({ permissions }: { permissions: readonly string[] }) {
  const t = useTranslations("admin.shell.quickCreate");
  const items: MenuItem[] = [];

  for (const group of GROUPS) {
    const allowed = group.actions.filter((action) => permissions.includes(action.permission));
    if (allowed.length === 0) continue;
    const isFirstGroup = items.length === 0;
    allowed.forEach((action, index) => {
      items.push({
        id: action.id,
        label: t(action.id),
        icon: action.icon,
        href: action.href,
        ...(index === 0 ? { groupLabel: t(`groups.${group.key}`), separatorBefore: !isFirstGroup } : {})
      });
    });
  }

  if (items.length === 0) return null;
  return (
    <DropdownMenu
      align="end"
      items={items}
      trigger={(props) => (
        <Button {...props} variant="primary" size="sm" iconStart={Plus}>
          <span className="hidden sm:inline">{t("label")}</span>
        </Button>
      )}
    />
  );
}
