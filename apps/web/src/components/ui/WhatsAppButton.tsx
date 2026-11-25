import type { ReactNode } from "react";
import { WhatsAppIcon } from "./icons";
import { buttonClass, type ButtonSize } from "./Button";

interface WhatsAppButtonProps {
  href: string;
  children?: ReactNode;
  label?: string;
  size?: ButtonSize;
  variant?: "solid" | "outline";
  className?: string;
  disabled?: boolean;
  onClick?: () => void;
}

/** Direct WhatsApp action button (`solid` green CTA or `outline` secondary question button). */
export function WhatsAppButton({
  href,
  children,
  label,
  size = "md",
  variant = "solid",
  className,
  disabled = false,
  onClick
}: WhatsAppButtonProps) {
  const iconOnly = children === undefined;
  const base = buttonClass({ variant: variant === "solid" ? "whatsapp" : "secondary", size, iconOnly });
  const outlineTone = variant === "outline" ? " hover:border-whatsapp hover:text-whatsapp" : "";
  return (
    <a
      href={disabled ? undefined : href}
      aria-disabled={disabled || undefined}
      target="_blank"
      rel="noreferrer"
      aria-label={iconOnly ? label : undefined}
      data-tip={iconOnly ? label : undefined}
      onClick={onClick}
      className={`${iconOnly ? "tip " : ""}${base}${outlineTone}${className ? ` ${className}` : ""}`}
    >
      <WhatsAppIcon size={size === "sm" ? 16 : 18} />
      {iconOnly ? null : children}
    </a>
  );
}
