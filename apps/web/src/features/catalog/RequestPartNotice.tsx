import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";

/**
 * "Can't find it?" under the results. `href` is the services page while the services offer is on, else the shop's WhatsApp
 * (or the contact form when the shop has no WhatsApp number).
 */
export function RequestPartNotice({ href }: { href: string }) {
  const t = useTranslations("catalog.requestPart");
  return (
    <Alert
      title={t("title")}
      action={
        <Button href={href} variant="outline" size="sm">
          {t("cta")}
        </Button>
      }
    >
      {t("body")}
    </Alert>
  );
}
