"use client";

import { useTranslations } from "next-intl";
import { Drawer } from "@/components/ds/Drawer";
import { LoginFlow } from "@/features/auth/LoginFlow";

/** Sign-in inside checkout: a side panel hosting the same email-code / Google flow; it closes when the person is in. */
export function SignInSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations("checkout.customer");

  return (
    <Drawer open={open} onClose={onClose} title={t("loginTitle")}>
      <LoginFlow next={undefined} onSignedIn={onClose} />
    </Drawer>
  );
}
