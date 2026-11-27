"use client";

import { Globe, Link, Lock } from "lucide-react";
import { useId } from "react";
import { useTranslations } from "next-intl";
import { ChoiceTile } from "@/components/ds/ChoiceTile";
import { VISIBILITIES, type Visibility } from "./build-visibility";

const ICONS = { Private: Lock, Link, Public: Globe } as const;

interface VisibilityPickerProps {
  value: Visibility;
  onChange: (value: Visibility) => void;
  /** A busy picker ignores clicks (a save is running). */
  busy?: boolean;
}

/** "Who can see this build?": private, by link or public, as three choice tiles with a line each. */
export function VisibilityPicker({ value, onChange, busy = false }: VisibilityPickerProps) {
  const t = useTranslations("builder.visibility");
  const name = useId();

  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="sr-only">{t("title")}</legend>
      {VISIBILITIES.map((entry) => (
        <ChoiceTile
          key={entry}
          name={name}
          value={entry}
          checked={value === entry}
          disabled={busy}
          onChange={() => onChange(entry)}
          icon={ICONS[entry]}
          title={t(`options.${entry}.label`)}
          description={t(`options.${entry}.note`)}
        />
      ))}
    </fieldset>
  );
}
