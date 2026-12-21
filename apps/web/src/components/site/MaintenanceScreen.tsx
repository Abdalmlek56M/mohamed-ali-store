"use client";

import { BRAND_NAME } from "@/lib/seo/brand";
import { Clock, Globe, KeyRound, MapPin, MessageCircle, Phone, ShieldAlert, Wrench } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useLocale } from "next-intl";
import { BrandLogo } from "@/components/ds/BrandLogo";
import { Button } from "@/components/ds/Button";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import type { MaintenanceSettings } from "@/lib/storefront";

export interface MaintenanceContactInfo {
  phone?: { label: string; href: string };
  whatsapp?: { label: string; href: string };
  address?: string;
  mapHref?: string;
  hours?: string;
}

interface MaintenanceGateProps {
  maintenance: MaintenanceSettings;
  canBypass: boolean;
  canManageSettings: boolean;
  englishEnabled: boolean;
  contact: MaintenanceContactInfo;
  children: ReactNode;
}

interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function computeCountdown(targetIso: string): CountdownParts | null {
  const diff = Date.parse(targetIso) - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return null;
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds };
}

/**
 * Wraps the storefront when Maintenance / Update Mode is enabled:
 * - Always allows `/login` so Staff & Testers can sign in cleanly.
 * - Staff & Testers with `Storefront.PreviewMaintenance` browse the storefront normally with a slim preview strip.
 * - Regular visitors see a calm, architectural, branded maintenance screen with optional live countdown & direct contacts.
 */
export function MaintenanceGate({
  maintenance,
  canBypass,
  canManageSettings,
  englishEnabled,
  contact,
  children
}: MaintenanceGateProps) {
  const pathname = usePathname();
  const locale = useLocale();
  const isAr = locale === "ar";

  if (!maintenance.enabled) return <>{children}</>;

  // Always allow staff & testers to reach /login to authenticate
  if (pathname === "/login" || pathname.startsWith("/login/")) {
    return <>{children}</>;
  }

  if (canBypass) {
    return (
      <>
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/40 bg-warning-soft px-4 py-2 text-caption font-semibold text-warning print:hidden"
        >
          <span className="inline-flex items-center gap-2">
            <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {isAr
                ? "وضع الصيانة والتحديث مُفعّل حالياً — أنت تتصفح المتجر بصلاحية المعاينة والاختبار."
                : "Maintenance & Update Mode is active — you are previewing the storefront with Staff / Tester access."}
            </span>
          </span>
          {canManageSettings ? (
            <Link
              href="/admin/settings"
              className="rounded-xs border border-warning/40 bg-surface px-2.5 py-1 text-caption font-bold text-text transition-colors hover:bg-surface-2"
            >
              {isAr ? "إعدادات الصيانة" : "Maintenance Settings"}
            </Link>
          ) : null}
        </div>
        {children}
      </>
    );
  }

  return <MaintenanceScreen maintenance={maintenance} englishEnabled={englishEnabled} contact={contact} />;
}

function MaintenanceScreen({
  maintenance,
  englishEnabled,
  contact
}: {
  maintenance: MaintenanceSettings;
  englishEnabled: boolean;
  contact: MaintenanceContactInfo;
}) {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const isAr = locale === "ar";
  const [countdown, setCountdown] = useState<CountdownParts | null>(() =>
    maintenance.endsAtUtc ? computeCountdown(maintenance.endsAtUtc) : null
  );

  useEffect(() => {
    if (!maintenance.endsAtUtc) return;
    const tick = () => setCountdown(computeCountdown(maintenance.endsAtUtc!));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [maintenance.endsAtUtc]);

  const title = isAr
    ? (maintenance.titleAr || "نقوم بتحديث المتجر الآن")
    : (maintenance.titleEn || "We are upgrading the store");
  const message = isAr
    ? (maintenance.messageAr || "نعمل حالياً على تحسينات وتحديثات تقنية لتقديم تجربة تسوق أسرع وأفضل. سنعود للعمل قريباً، ويمكنك التواصل معنا مباشرة عبر واتساب أو الهاتف في أي وقت.")
    : (maintenance.messageEn || "We are carrying out scheduled updates to make the store faster and better. We will be back shortly — in the meantime, reach us directly via WhatsApp or phone.");

  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[#03080F] text-[#E8F1FB]">
      {/* Subtle architectural gradient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 70% 50% at 50% 0%, rgba(10, 116, 224, 0.32), transparent 70%), linear-gradient(180deg, #0A1422 0%, #03080F 100%)"
        }}
      />

      {/* Top minimal bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-6">
        <BrandLogo size="sm" />
        <div className="flex items-center gap-2">
          {englishEnabled ? (
            <button
              type="button"
              onClick={() => router.replace(pathname, { locale: isAr ? "en" : "ar" })}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#1E3250] bg-[#0A1422]/80 px-3 text-caption font-semibold text-[#E8F1FB] transition-colors hover:border-[#0A74E0] hover:bg-[#10203A]"
            >
              <Globe className="size-3.5 text-[#86dcff]" aria-hidden="true" />
              <span>{isAr ? "English" : "العربية"}</span>
            </button>
          ) : null}
        </div>
      </header>

      {/* Main centered architectural card */}
      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-5 py-8 text-center">
        <div className="cut-corner-lg relative w-full overflow-hidden border border-[#1E3250] bg-[#0A1422]/90 p-7 shadow-lg backdrop-blur-md sm:p-11">
          {/* Top brand accent line */}
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0A74E0] via-[#1B8FFF] to-[#86dcff]" />

          <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-[#0A74E0]/40 bg-[#0A74E0]/15 px-3.5 py-1.5 text-caption font-bold text-[#86dcff]">
            <Wrench className="size-3.5" aria-hidden="true" />
            <span>{isAr ? "صيانة وتحديث مُجدوَل" : "Scheduled Upgrade"}</span>
          </div>

          <h1 className="m-0 font-display text-2xl font-extrabold leading-tight text-white sm:text-4xl">
            {title}
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-body leading-relaxed text-[#9DB0C8] sm:text-body-lg">
            {message}
          </p>

          {/* Live Countdown Timer */}
          {countdown ? (
            <div className="mt-8 flex flex-col items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-caption font-semibold text-[#86dcff]">
                <Clock className="size-3.5" aria-hidden="true" />
                <span>{isAr ? "الوقت المتوقع للعودة" : "Estimated time remaining"}</span>
              </span>
              <div dir="ltr" className="grid grid-cols-4 gap-2.5 sm:gap-4">
                {(
                  [
                    { val: pad(countdown.days), label: isAr ? "يوم" : "Days" },
                    { val: pad(countdown.hours), label: isAr ? "ساعة" : "Hours" },
                    { val: pad(countdown.minutes), label: isAr ? "دقيقة" : "Mins" },
                    { val: pad(countdown.seconds), label: isAr ? "ثانية" : "Secs" }
                  ] as const
                ).map((unit) => (
                  <div
                    key={unit.label}
                    className="flex min-w-[66px] flex-col items-center rounded-md border border-[#1E3250] bg-[#03080F]/80 px-3 py-3 sm:min-w-[84px]"
                  >
                    <span className="font-price text-2xl font-extrabold tabular-nums text-white sm:text-3xl">
                      {unit.val}
                    </span>
                    <span className="mt-1 text-[11px] font-medium text-[#6B84A3]">{unit.label}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Direct Contact Actions */}
          {(contact.whatsapp || contact.phone || contact.mapHref) ? (
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3 border-t border-[#16263A] pt-7">
              {contact.whatsapp ? (
                <Button href={contact.whatsapp.href} variant="whatsapp" size="md" iconStart={MessageCircle}>
                  {isAr ? "تواصل عبر واتساب" : "Chat on WhatsApp"}
                </Button>
              ) : null}
              {contact.phone ? (
                <Button
                  href={contact.phone.href}
                  variant="outline"
                  size="md"
                  iconStart={Phone}
                  className="border-[#253E5C] bg-[#10203A] text-white hover:bg-[#16263A]"
                >
                  <span dir="ltr" className="font-price">{contact.phone.label}</span>
                </Button>
              ) : null}
              {contact.mapHref ? (
                <Button
                  href={contact.mapHref}
                  variant="outline"
                  size="md"
                  iconStart={MapPin}
                  className="border-[#253E5C] bg-[#10203A] text-white hover:bg-[#16263A]"
                >
                  {isAr ? "موقع المتجر" : "Store Location"}
                </Button>
              ) : null}
            </div>
          ) : null}

          {contact.address || contact.hours ? (
            <div className="mt-5 flex flex-col gap-1 text-caption text-[#6B84A3]">
              {contact.address ? <span>{contact.address}</span> : null}
              {contact.hours ? <span>{contact.hours}</span> : null}
            </div>
          ) : null}
        </div>
      </main>

      {/* Discreet footer with Staff/Tester Sign-In */}
      <footer className="relative z-10 mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-caption text-[#6B84A3]">
        <span>© {new Date().getFullYear()} {BRAND_NAME}</span>
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-caption font-medium text-[#9DB0C8] transition-colors hover:text-white"
        >
          <KeyRound className="size-3.5" aria-hidden="true" />
          <span>{isAr ? "دخول فريق العمل والمُختبرين" : "Staff & Tester Sign In"}</span>
        </Link>
      </footer>
    </div>
  );
}
