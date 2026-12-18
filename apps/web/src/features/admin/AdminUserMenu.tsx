"use client";

import { ChevronDown, Globe, LayoutGrid, List, LogOut, Moon, Sun, User, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Avatar } from "@/components/ds/Avatar";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import type { SessionUser } from "@/features/auth/session-store";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { persistLocalePreference } from "@/lib/locale-preference";
import { setTheme, useTheme, type Theme } from "@/lib/use-theme";
import { useDensity } from "./kit/use-density";

const KNOWN_ROLES = ["Owner"] as const;
type KnownRole = (typeof KNOWN_ROLES)[number];
const isKnownRole = (code: string): code is KnownRole => KNOWN_ROLES.some((known) => known === code);

const ITEM =
  "flex min-h-10 w-full items-center gap-2.5 rounded-sm px-2.5 text-start text-body text-text " +
  "transition-colors duration-120 ease-standard hover:bg-surface-2";
const CHOICE =
  "flex min-h-9 items-center justify-center gap-1.5 rounded-sm border border-border px-2 text-small font-medium " +
  "text-text-2 transition-colors duration-120 ease-standard hover:bg-surface-2 hover:text-text " +
  "aria-checked:border-primary aria-checked:bg-primary-soft aria-checked:font-semibold aria-checked:text-link";

export interface UserMenuLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

interface AdminUserMenuProps {
  user: SessionUser;
  onSignOut: () => void;
  onNavigate?: () => void;
  /** Shows the table density selector (useful in Admin tables; optional in Cashier). */
  showDensity?: boolean;
  /** Optional extra navigation links shown inside the dropdown menu (e.g. Back to Admin / Open Store on Cashier). */
  extraLinks?: readonly UserMenuLink[];
  /** Renders trigger colors suitable for dark bar headers (e.g. Cashier top bar). */
  onBar?: boolean;
}

/** Compact top-bar user menu: avatar, name, role, theme, language, optional table density, extra links, profile and sign out. */
export function AdminUserMenu({ user, onSignOut, onNavigate, showDensity = true, extraLinks = [], onBar = false }: AdminUserMenuProps) {
  const t = useTranslations("admin.shell");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const theme = useTheme();
  const [density, setDensity] = useDensity(user.username);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const name = user.fullName || user.email;
  const role = user.roles.find(isKnownRole);
  const roleLabel = role ? t(`roles.${role}`) : t("roles.staff");

  const close = useCallback((focusTrigger: boolean) => {
    setOpen(false);
    if (focusTrigger) trigger.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (root.current && event.target instanceof Node && !root.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    menu.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function chooseTheme(next: Theme) {
    setTheme(next);
    close(true);
  }

  function switchLocale(nextLocale: "ar" | "en") {
    if (nextLocale === locale) {
      close(true);
      return;
    }
    persistLocalePreference(nextLocale);
    close(false);
    router.replace(pathname, { locale: nextLocale });
  }

  function menuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }
    const items = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[current < 0 ? 0 : (current + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length]?.focus();
    }
  }

  function menuBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  }

  return (
    <div ref={root} className="relative" onKeyDown={menuKeyDown} onBlur={menuBlur}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
        className={cx(
          "flex h-10 items-center gap-2 rounded-xl px-2 text-start transition-colors duration-120 ease-standard",
          onBar ? "text-on-bar hover:bg-white/10" : "hover:bg-surface-3"
        )}
      >
        <Avatar name={name} size="sm" />
        <span className="hidden min-w-0 flex-col text-start lg:flex">
          <span dir="auto" className={cx("max-w-36 truncate text-small font-semibold leading-tight", onBar ? "text-on-bar" : "text-text")}>{name}</span>
          <span className={cx("truncate text-caption", onBar ? "text-on-bar-2" : "text-text-3")}>{roleLabel}</span>
        </span>
        <ChevronDown
          className={cx("size-4 transition-transform duration-120 ease-standard", onBar ? "text-on-bar-2" : "text-text-3", open && "rotate-180")}
          strokeWidth={ICON_STROKE}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label={t("menu.label")}
          className="absolute end-0 top-full z-50 mt-1.5 flex w-60 flex-col gap-1 rounded-md border border-border bg-surface p-2 text-text shadow-md"
        >
          <div role="group" aria-label={t("menu.appearance")} className="flex flex-col gap-1 px-1 pt-0.5">
            <span aria-hidden="true" className="px-1 text-caption font-semibold text-text-3">
              {t("menu.appearance")}
            </span>
            <div className="grid grid-cols-2 gap-1">
              <button type="button" role="menuitemradio" aria-checked={theme === "light"} onClick={() => chooseTheme("light")} className={CHOICE}>
                <Sun className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" /> {t("menu.light")}
              </button>
              <button type="button" role="menuitemradio" aria-checked={theme === "dark"} onClick={() => chooseTheme("dark")} className={CHOICE}>
                <Moon className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" /> {t("menu.dark")}
              </button>
            </div>
          </div>

          <div role="group" aria-label={t("menu.language")} className="flex flex-col gap-1 px-1 pt-1">
            <span aria-hidden="true" className="inline-flex items-center gap-1 px-1 text-caption font-semibold text-text-3">
              <Globe className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
              {t("menu.language")}
            </span>
            <div className="grid grid-cols-2 gap-1">
              <button type="button" role="menuitemradio" aria-checked={locale === "ar"} onClick={() => switchLocale("ar")} className={CHOICE}>
                العربية
              </button>
              <button type="button" role="menuitemradio" aria-checked={locale === "en"} onClick={() => switchLocale("en")} className={CHOICE}>
                English
              </button>
            </div>
          </div>

          {showDensity ? (
            <div role="group" aria-label={t("menu.density")} className="flex flex-col gap-1 px-1 pt-1">
              <span aria-hidden="true" className="px-1 text-caption font-semibold text-text-3">
                {t("menu.density")}
              </span>
              <div className="grid grid-cols-2 gap-1">
                <button type="button" role="menuitemradio" aria-checked={density === "comfortable"} onClick={() => setDensity("comfortable")} className={CHOICE}>
                  <LayoutGrid className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" /> {t("menu.comfortable")}
                </button>
                <button type="button" role="menuitemradio" aria-checked={density === "compact"} onClick={() => setDensity("compact")} className={CHOICE}>
                  <List className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" /> {t("menu.compact")}
                </button>
              </div>
            </div>
          ) : null}

          <div role="separator" className="my-1 h-px bg-border" />

          {extraLinks.map(({ href, label, icon: Icon }) => (
            <Link
              key={href + label}
              href={href}
              role="menuitem"
              onClick={() => {
                close(false);
                onNavigate?.();
              }}
              className={ITEM}
            >
              <Icon className="size-4 text-text-2" strokeWidth={ICON_STROKE} aria-hidden="true" /> {label}
            </Link>
          ))}

          <Link
            href="/account/profile"
            role="menuitem"
            onClick={() => {
              close(false);
              onNavigate?.();
            }}
            className={ITEM}
          >
            <User className="size-4 text-text-2" strokeWidth={ICON_STROKE} aria-hidden="true" /> {t("menu.profile")}
          </Link>

          <div role="separator" className="my-1 h-px bg-border" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close(false);
              onSignOut();
            }}
            className={`${ITEM} text-danger hover:bg-danger-soft`}
          >
            <LogOut className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" /> {t("menu.signOut")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
