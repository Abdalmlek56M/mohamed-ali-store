"use client";

import { Clock3, Pin, PinOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";
import { Link } from "@/i18n/navigation";
import { IconButton } from "./IconButton";
import type { AdminNavItem } from "./AdminShell";
import { readIds } from "./shortcut-rules";

const listeners = new Set<() => void>();
const memory = new Map<string, string>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function read(key: string) {
  if (memory.has(key)) return memory.get(key)!;
  try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
}
function save(key: string, ids: string[]) {
  const value = JSON.stringify(ids);
  if (read(key) === value) return;
  memory.set(key, value);
  try { localStorage.setItem(key, value); } catch { /* Keep the current session usable. */ }
  listeners.forEach((notify) => notify());
}

/** Only area IDs are saved. Labels and links always come from the current allowed navigation. */
export function AdminShortcuts({ nav, username, onNavigate }: { nav: AdminNavItem[]; username: string; onNavigate?: () => void }) {
  const t = useTranslations("admin.nav.shortcuts");
  const active = nav.find((item) => item.active)?.id;
  const pinsKey = "mas.pins." + username;
  const recentKey = "mas.recent." + username;
  const pins = readIds(useSyncExternalStore(subscribe, () => read(pinsKey), () => ""));
  const recent = readIds(useSyncExternalStore(subscribe, () => read(recentKey), () => ""));
  useEffect(() => {
    if (active) save(recentKey, [active, ...readIds(read(recentKey)).filter((id) => id !== active)].slice(0, 5));
  }, [active, recentKey]);
  const pinned = !!active && pins.includes(active);
  function links(ids: string[]) {
    return ids.map((id) => nav.find((entry) => entry.id === id)).map((item) => item ? (
      <Link key={item.id} href={item.href} onClick={onNavigate} className="inline-flex min-h-11 items-center rounded-lg px-2 text-small font-medium text-link hover:bg-primary-soft">{item.label}</Link>
    ) : null);
  }
  return (
    <div className="mb-2 rounded-xl bg-surface-2 p-1">
      <div className="flex items-start gap-1">
        <details className="min-w-0 flex-1">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-small font-medium text-text-2 hover:bg-surface">
            <Clock3 className="size-4" aria-hidden="true" />{t("recent")}
          </summary>
          {links(recent)}
        </details>
        {active ? <IconButton icon={pinned ? PinOff : Pin} label={t(pinned ? "unpin" : "pin")} className="size-11"
          onClick={() => save(pinsKey, pinned ? pins.filter((id) => id !== active) : [active, ...pins])} /> : null}
      </div>
      {pins.some((id) => nav.some((item) => item.id === id)) ? (
        <div role="group" aria-label={t("pinned")} className="flex flex-wrap border-t border-border">{links(pins)}</div>
      ) : null}
    </div>
  );
}
