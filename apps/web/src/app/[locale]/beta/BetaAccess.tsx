"use client";

import { ArrowLeft, Globe2, KeyRound, LockKeyhole, LogOut, Store } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { BrandLogo } from "@/components/ds/BrandLogo";
import { Button } from "@/components/ds/Button";
import { LoginFlow } from "@/features/auth/LoginFlow";
import { signOut } from "@/features/auth/session-store";
import { useSession } from "@/features/auth/use-session";
import { persistLocalePreference } from "@/lib/locale-preference";

export function BetaAccess() {
  const t = useTranslations("privateBeta");
  const arabic = useLocale() === "ar";
  const session = useSession();
  const [login, setLogin] = useState(false);
  const user = session.status === "signedIn" ? session.user : null;
  const allowed = user?.roles.includes("Owner") || user?.permissions.includes("Storefront.PreviewMaintenance");

  function switchLanguage() {
    persistLocalePreference(arabic ? "en" : "ar");
    window.location.assign(arabic ? "/beta" : "/ar/beta");
  }

  return (
    <main data-private-beta className="grid min-h-dvh place-items-center bg-gradient-to-br from-primary-soft via-surface-2 to-surface-3 px-4 py-8 text-text">
      <section className="w-full min-w-0 max-w-md overflow-hidden rounded-3xl border border-border bg-surface shadow-lg">
        <div className="h-1 bg-gradient-to-r from-primary to-cyan" />
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-6">
          <BrandLogo size="sm" />
          <Button variant="ghost" size="sm" iconStart={Globe2} onClick={switchLanguage}>{t("language")}</Button>
        </div>
        <div className="p-6 sm:p-9">
          {login && !user ? (
            <>
              <Button size="sm" variant="ghost" className="mb-4 rtl:[&_svg]:rotate-180" iconStart={ArrowLeft} onClick={() => setLogin(false)}>{t("back")}</Button>
              <LoginFlow next={undefined} onSignedIn={() => setLogin(false)} />
            </>
          ) : (
            <div className="flex flex-col items-center text-center">
              <span className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-4 py-2 text-caption font-bold text-link">
                <LockKeyhole aria-hidden className="size-4" />{t("label")}
              </span>
              <h1 className="mt-5 text-balance font-display text-h2 font-bold">{t("title")}</h1>
              <p className="mb-7 mt-3 text-pretty text-body leading-relaxed text-text-2">{t("description")}</p>
              {allowed ? (
                <Button fullWidth size="lg" iconStart={Store} onClick={() => window.location.assign(arabic ? "/ar" : "/")}>{t("enter")}</Button>
              ) : user ? (
                <>
                  <p role="status" className="mb-4 rounded-xl bg-surface-2 p-3 text-body text-text">{t("denied")}</p>
                  <Button fullWidth variant="outline" iconStart={LogOut} onClick={() => void signOut().catch(() => window.location.reload())}>{t("switch")}</Button>
                </>
              ) : (
                <Button fullWidth size="lg" iconStart={KeyRound} loading={session.status === "loading"} onClick={() => setLogin(true)}>{t("login")}</Button>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
