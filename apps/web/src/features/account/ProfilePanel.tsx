"use client";

import { useTranslations } from "next-intl";
import { Divider } from "@/components/ds/Divider";
import { useSession } from "@/features/auth/use-session";
import { OrderSection } from "@/features/tracking/OrderSection";
import { AvatarEditor } from "./AvatarEditor";
import { EmailChange } from "./EmailChange";
import { LoginMethods } from "./LoginMethods";
import { NewDeviceAlerts } from "./NewDeviceAlerts";
import { PageHeader } from "./PageHeader";
import { ProfileForm } from "./ProfileForm";
import { SessionsList } from "./SessionsList";

/** "Settings & security": one card each for the profile, the email, the sign-in methods with the new-device alert, and the signed-in devices. */
export function ProfilePanel() {
  const t = useTranslations("account.profile");
  const session = useSession();
  if (session.status !== "signedIn") return null;
  const { user } = session;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("title")} />
      <OrderSection title={t("sections.profile")}>
        <AvatarEditor user={user} />
        <Divider />
        <ProfileForm user={user} />
      </OrderSection>
      <OrderSection title={t("sections.email")}>
        <EmailChange email={user.email} />
      </OrderSection>
      <OrderSection title={t("methods.title")}>
        <LoginMethods />
        <Divider />
        <NewDeviceAlerts />
      </OrderSection>
      <OrderSection title={t("sessions.title")}>
        <SessionsList />
      </OrderSection>
    </div>
  );
}
