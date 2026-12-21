"use client";

import { MessageSquarePlus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { IconButton } from "@/components/ds/IconButton";
import { ICON_STROKE } from "@/components/ds/variants";
import { Link } from "@/i18n/navigation";

const key = "store.feedback.notice.dismissed";
const subscribe = (notify: () => void) => {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
};
function dismissed() {
  try { return localStorage.getItem(key) === "1"; } catch { return false; }
}

export function FeedbackNotice() {
  const t = useTranslations("feedback");
  const [hidden, setHidden] = useState(false);
  const stored = useSyncExternalStore(subscribe, dismissed, () => false);
  if (hidden || stored) return null;
  return (
    <aside className="flex items-center justify-center gap-2 border-b border-border bg-surface-2 px-3">
      <Link href="/feedback" className="flex min-h-11 items-center gap-2 py-1 text-small font-medium text-link">
        <MessageSquarePlus className="size-5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
        {t("notice")}
      </Link>
      <IconButton icon={X} label={t("dismiss")} className="size-11 shrink-0" onClick={() => {
        setHidden(true);
        try { localStorage.setItem(key, "1"); } catch { /* Private browsing may disable storage. */ }
      }} />
    </aside>
  );
}
