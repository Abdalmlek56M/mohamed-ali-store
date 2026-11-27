"use client";

import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchInvoices } from "./account-api";

/** "Invoice" for an order, once the shop has issued one; nothing while loading, when it fails or when there is none. */
export function OrderInvoiceLink({ reference }: { reference: string }) {
  const t = useTranslations("account.order");
  const { state } = useLoad(fetchInvoices);
  const invoice = state.status === "ready" ? state.data.find((candidate) => candidate.orderReference === reference) : undefined;
  if (!invoice) return null;

  return (
    <Button href={`/i/${invoice.accessToken}`} variant="outline" iconStart={FileText} fullWidth>
      {t("invoice")}
    </Button>
  );
}
