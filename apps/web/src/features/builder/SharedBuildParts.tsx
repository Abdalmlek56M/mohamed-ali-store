import { useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { BuildPartRow } from "./BuildPartRow";

interface SharedBuildPartsProps {
  priceOption: string;
  parts: Schemas["BuilderPartView"][];
  slotNames: Readonly<Record<string, string>>;
  warrantyVisible: boolean;
}

/** The parts of a shared build, one row each: photo, slot, model, condition and the price at which the build sells it. */
export function SharedBuildParts({ priceOption, parts, slotNames, warrantyVisible }: SharedBuildPartsProps) {
  const t = useTranslations("sharedBuild");

  return (
    <section aria-labelledby="shared-build-parts" className="overflow-hidden rounded-md border border-border bg-surface">
      <h2 id="shared-build-parts" className="border-b border-border bg-surface-2 px-4 py-3 font-display text-h4 text-text">
        {t("parts")}
      </h2>
      <ul className="divide-y divide-border">
        {parts.map((part) => (
          <li key={part.item.code} className="p-4">
            <BuildPartRow priceOption={priceOption} part={part} slotName={slotNames[part.slot] ?? part.slot} warrantyVisible={warrantyVisible} />
          </li>
        ))}
      </ul>
    </section>
  );
}
