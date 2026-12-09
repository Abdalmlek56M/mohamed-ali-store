"use client";

import { Boxes, Plus, Receipt, ScanBarcode } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { DropdownMenu, type MenuItem } from "@/components/ds/DropdownMenu";
import { CASHIER_HOME } from "./admin-nav";

/** The "+" of the top bar: the three things staff start most often, one click from any admin page. */
export function QuickCreate({ permissions }: { permissions: readonly string[] }) {
  const t = useTranslations("admin.shell.quickCreate");
  const items: MenuItem[] = [
    ...(permissions.includes("Sales.CreatePOS") ? [{ id: "sale", label: t("sale"), icon: ScanBarcode, href: CASHIER_HOME }] : []),
    ...(permissions.includes("Purchasing.ReceiveGoods") ? [{ id: "receive", label: t("receive"), icon: Boxes, href: "/admin/purchases/new" }] : []),
    ...(permissions.includes("Finance.ManageExpenses") ? [{ id: "expense", label: t("expense"), icon: Receipt, href: "/admin/expenses#new-expense" }] : [])
  ];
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
