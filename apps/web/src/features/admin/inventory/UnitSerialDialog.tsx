"use client";

import { Save, Wand2 } from "lucide-react";
import { useState } from "react";
import { useLocale } from "next-intl";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { TextField } from "@/components/ds/TextField";
import { generateStoreSerialCode } from "@/lib/barcode-code128";
import { normalizeScannedSerial } from "@/lib/serial-scanner-rules";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { setUnitSerial, type StockUnit } from "./inventory-api";

interface UnitSerialDialogProps {
  unit: StockUnit;
  itemCode: string;
  unitIndex: number;
  onSaved: () => Promise<void>;
  onClose: () => void;
}

/** Scans, edits, or auto-generates the serial number on one existing inventory unit. */
export function UnitSerialDialog({ unit, itemCode, unitIndex, onSaved, onClose }: UnitSerialDialogProps) {
  const locale = useLocale();
  const isAr = locale === "ar";
  const submit = useSubmit();
  const [serial, setSerial] = useState(unit.serialNumber ?? "");

  return (
    <Dialog open onClose={onClose} title={isAr ? "تسجيل / تعديل السيريال" : "Set Unit Serial Number"}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit.run(async () => {
            await setUnitSerial(unit.id, serial.trim() || null);
            await onSaved();
            onClose();
          }, isAr ? "تم حفظ السيريال." : "Serial saved.");
        }}
      >
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <TextField
              label={isAr ? "الرقم التسلسلي (Serial)" : "Serial Number"}
              dir="ltr"
              autoFocus
              maxLength={64}
              value={serial}
              onChange={(event) => setSerial(normalizeScannedSerial(event.target.value))}
              placeholder={isAr ? "امسح أو اكتب السيريال..." : "Scan or type serial..."}
            />
          </div>
          <BarcodeScanButton onScan={(code) => setSerial(code)} className="mb-0.5 shrink-0" />
          <Button
            type="button"
            variant="outline"
            size="sm"
            iconStart={Wand2}
            className="mb-0.5 shrink-0"
            onClick={() => setSerial(generateStoreSerialCode(itemCode, unitIndex + 1))}
          >
            {isAr ? "تلقائي" : "Auto"}
          </Button>
        </div>
        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {isAr ? "إلغاء" : "Cancel"}
          </Button>
          <Button type="submit" variant="primary" iconStart={Save} loading={submit.busy}>
            {isAr ? "حفظ السيريال" : "Save Serial"}
          </Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}
