import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";

/** "Can't find it?" under the results: sends the visitor to the services page to request a part. */
export function RequestPartNotice() {
  const t = useTranslations("catalog.requestPart");
  return (
    <Alert
      title={t("title")}
      action={
        <Button href="/services" variant="outline" size="sm">
          {t("cta")}
        </Button>
      }
    >
      {t("body")}
    </Alert>
  );
}
