import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export default function AdminNotFound() {
  const t = useTranslations("admin.shell.notFound");
  return (
    <section className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-surface p-8">
      <h1 className="m-0 font-display text-h1 text-text">{t("title")}</h1>
      <Link href="/admin" className="font-bold text-link underline hover:text-primary-hover">{t("home")}</Link>
    </section>
  );
}
