import type { ReactNode } from "react";
import { HelpIcon } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";

/** Outlined helper link pill styled with Phase 0 tokens. */
export function HelpLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="press inline-flex min-h-10 w-fit items-center gap-2 rounded-sm border border-line-strong bg-panel px-3.5 text-sm font-medium text-fg transition-colors hover:border-blue hover:text-blue-text"
    >
      <span aria-hidden="true" className="text-blue-text"><HelpIcon size={16} /></span>
      {children}
    </Link>
  );
}
