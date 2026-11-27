import { ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Badge } from "@/components/ds/Badge";
import { Price } from "@/components/ds/Price";
import { parseCondition } from "@/lib/condition";
import { ConditionTag } from "./ConditionTag";
import { PartPhoto } from "./PartPhoto";

interface BuildPartRowProps {
  part: Schemas["BuilderPartView"];
  /** The slot's name above the part's name (shared build, quote); the builder's own rows sit under the slot's heading. */
  slotName?: string;
  /** The warranty label shows only while the shop shows warranty to customers. */
  warrantyVisible: boolean;
  /** Under the badges: the quantity stepper. */
  controls?: ReactNode;
  /** Under the price: remove. */
  actions?: ReactNode;
}

/** One chosen part: photo tile, name, condition, quantity and the line price. */
export function BuildPartRow({ part, slotName, warrantyVisible, controls, actions }: BuildPartRowProps) {
  const t = useTranslations("builder.part");
  const condition = parseCondition(part.item.condition);

  return (
    <div className="flex items-start gap-3">
      <PartPhoto storageKey={part.item.thumbnailStorageKey} sizes="64px" className="size-16 rounded-sm" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {slotName ? <span className="text-caption text-text-3">{slotName}</span> : null}
        <span dir="auto" className="line-clamp-2 text-body font-medium text-text">
          <bdi>{part.item.modelName}</bdi>
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {condition ? <ConditionTag condition={condition} /> : null}
          {part.quantity > 1 && !controls ? (
            <Badge tone="neutral">
              {t("quantity")} <bdi className="font-price">{part.quantity}</bdi>
            </Badge>
          ) : null}
          {warrantyVisible && part.item.warrantyLabel ? (
            <Badge tone="neutral" icon={ShieldCheck}>
              {part.item.warrantyLabel}
            </Badge>
          ) : null}
          {!part.isAvailable ? <Badge tone="warning">{t("unavailable")}</Badge> : null}
        </div>
        {controls ? <div className="self-start">{controls}</div> : null}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <Price amount={part.lineTotal} size="md" />
        {actions}
      </div>
    </div>
  );
}
