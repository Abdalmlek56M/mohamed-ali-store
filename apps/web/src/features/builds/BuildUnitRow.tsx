import { ShieldCheck } from "lucide-react";
import type { Schemas } from "@mas/api-client";
import { Badge } from "@/components/ds/Badge";
import { Price } from "@/components/ds/Price";
import { SlotIcon } from "@/features/builder/SlotIcon";
import { ConditionTag } from "@/features/builder/ConditionTag";
import { parseCondition } from "@/lib/condition";

interface BuildUnitRowProps {
  unit: Schemas["PublicUnitView"];
  /** The builder slot the part sits in and its name above the part's name; both absent for a part no slot covers. */
  slot: { key: string; name: string } | null;
  /** The warranty label shows only while the shop shows warranty to customers. */
  warrantyVisible: boolean;
  /** The part's own price, only for a build the owner allows to be split. */
  showPrice: boolean;
}

/** One part of a ready build: slot icon tile, slot name, model, New / Used, warranty and (when the build can be split) its price. */
export function BuildUnitRow({ unit, slot, warrantyVisible, showPrice }: BuildUnitRowProps) {
  const condition = parseCondition(unit.condition);

  return (
    <div className="flex items-start gap-3">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-sm bg-surface-2 text-text-2">
        <SlotIcon slot={slot?.key ?? ""} className="size-6" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {slot ? <span className="text-caption text-text-3">{slot.name}</span> : null}
        <span dir="auto" className="text-body font-medium text-text">
          <bdi>{unit.name}</bdi>
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {condition ? <ConditionTag condition={condition} /> : null}
          {warrantyVisible && unit.warrantyLabel ? (
            <Badge tone="neutral" icon={ShieldCheck}>
              {unit.warrantyLabel}
            </Badge>
          ) : null}
        </div>
      </div>
      {showPrice && unit.partPrice != null ? <Price amount={unit.partPrice} size="md" /> : null}
    </div>
  );
}
