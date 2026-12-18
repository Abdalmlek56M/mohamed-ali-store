"use client";

import { Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";

/** Prints the invoice (or saves it as a PDF) from the browser; hidden on the printed page. */
export function PrintButton() {
  const t = useTranslations("invoice");
  return <Button type="button" variant="primary" iconStart={Printer} onClick={() => window.print()}>{t("print")}</Button>;
}
