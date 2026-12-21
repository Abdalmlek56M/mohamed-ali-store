"use client";

import { useState } from "react";
import { Select } from "@/components/ds/Select";
import { Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";

/** Prints the invoice (or saves it as a PDF) from the browser; hidden on the printed page. */
export function PrintButton() {
  const t = useTranslations("invoice");
  const [paper, setPaper] = useState("a4");
  const roll = paper === "a4" ? undefined : paper;
  return (
    <>
      <Select label={t("paper")} hideLabel data-invoice-roll={roll} value={paper}
        wrapperClassName="min-w-0 max-sm:w-full" onChange={event => setPaper(event.target.value)}>
        <option value="a4">{t("sheet")}</option>
        <option value="80">{t("roll80")}</option>
        <option value="58">{t("roll58")}</option>
      </Select>
      <Button type="button" variant="primary" iconStart={Printer} onClick={async () => {
        await document.fonts.ready;
        window.print();
      }}>{t("print")}</Button>
      {roll && <p role="status" className="m-0 basis-full text-start text-caption text-text-2">{t("rollHelp", { size: roll })}</p>}
    </>
  );
}
