"use client";

import { Camera, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { multipart, unwrap } from "@mas/api-client";
import { Avatar } from "@/components/ds/Avatar";
import { Button } from "@/components/ds/Button";
import { refreshSession, type SessionUser } from "@/features/auth/session-store";
import { browserApi } from "@/lib/api/browser";
import { mediaUrl } from "@/lib/media";
import { avatarProblem } from "./profile-rules";

/** The profile picture (initials when there is none) with upload and remove. */
export function AvatarEditor({ user }: { user: SessionUser }) {
  const t = useTranslations("account.profile.avatar");
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<"type" | "size" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      await refreshSession();
    } catch {
      setProblem("failed");
    } finally {
      setBusy(false);
    }
  }

  function pick(file: File | undefined) {
    if (!file) return;
    const refused = avatarProblem(file);
    if (refused) return setProblem(refused);
    const form = new FormData();
    form.set("image", file);
    void run(() => unwrap(browserApi().POST("/api/v1/identity/profile/avatar", multipart(form))));
    if (input.current) input.current.value = "";
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Avatar name={user.fullName || user.email} imageSrc={user.avatarStorageKey ? mediaUrl(user.avatarStorageKey) : undefined} className="size-16 text-h3" />
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" iconStart={Camera} loading={busy} onClick={() => input.current?.click()}>
            {user.avatarStorageKey ? t("change") : t("upload")}
          </Button>
          {user.avatarStorageKey ? (
            <Button variant="ghost" size="sm" iconStart={Trash2} className="text-danger" disabled={busy} onClick={() => void run(() => unwrap(browserApi().DELETE("/api/v1/identity/profile/avatar")))}>
              {t("remove")}
            </Button>
          ) : null}
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" tabIndex={-1} aria-label={t("upload")} onChange={(event) => pick(event.target.files?.[0])} className="sr-only" />
        <p className="text-caption text-text-3">{t("hint")}</p>
        {problem ? <p role="alert" className="text-caption text-danger">{t(`errors.${problem}`)}</p> : null}
      </div>
    </div>
  );
}
