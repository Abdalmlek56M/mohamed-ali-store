"use client";

import { Eye, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { IconButton } from "@/components/ds/IconButton";

/**
 * Row actions retain a localized accessible name and a focus tooltip.
 */
export function RowAction({ kind, subject, href, onClick, current }: {
  kind: "view" | "edit" | "viewEdit";
  subject: string;
  href?: string;
  onClick?: () => void;
  current?: boolean;
}) {
  const t = useTranslations("admin.kit.rows");
  const Icon = kind === "view" ? Eye : Pencil;
  const name = `${t(kind)}: ${subject}`;

  return (
    <IconButton
      href={href}
      variant={current ? "primary" : "outline"}
      size="sm"
      icon={Icon}
      label={name}
      tooltipAlign="end"
      className="max-sm:size-11"
      aria-current={current ? "true" : undefined}
      onClick={onClick}
    />
  );
}
