"use client";

import { Copy } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Dialog } from "@/components/ds/Dialog";
import { TextField } from "@/components/ds/TextField";
import { loginHref } from "@/features/auth/auth-rules";
import { useSession } from "@/features/auth/use-session";
import { SHARE_NAME_MAX } from "./builder-state";
import type { Visibility } from "./build-visibility";
import type { ShareLink } from "./share-link";
import { VisibilityPicker } from "./VisibilityPicker";

interface ShareDialogProps {
  open: boolean;
  onClose: () => void;
  /** There are parts and their check is done. */
  canShare: boolean;
  shared: ShareLink | null;
  /** The builder's own path with the parts, where sign-in comes back to. */
  builderPath: string;
  onCopyLink: () => void;
  name: string;
  onNameChange: (value: string) => void;
  visibility: Visibility;
  onVisibilityChange: (value: Visibility) => void;
  shareFailed: boolean;
}

/** The note after the link was copied: what was saved and who can open it. */
function copiedKey(shared: ShareLink): "copiedPlain" | "copiedSaved" | "copiedPrivate" | "copiedPublic" {
  if (!shared.saved) return "copiedPlain";
  return shared.visibility === "Private" ? "copiedPrivate" : shared.visibility === "Public" ? "copiedPublic" : "copiedSaved";
}

/**
 * "Save & Share": the optional name, who can open the build, and the copy button. A signed-out visitor sees the same three choices; picking private
 * or public asks them to sign in first (the sign-in comes back to the builder with the same parts).
 */
export function ShareDialog({ open, onClose, canShare, shared, builderPath, onCopyLink, name, onNameChange, visibility, onVisibilityChange, shareFailed }: ShareDialogProps) {
  const t = useTranslations("builder.share");
  const session = useSession();
  const [asking, setAsking] = useState(false);

  function choose(value: Visibility) {
    if (session.status === "signedIn") {
      setAsking(false);
      onVisibilityChange(value);
    } else {
      setAsking(value !== "Link");
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("title")}
      description={t("description")}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {t("close")}
          </Button>
          <Button iconStart={Copy} disabled={!canShare} onClick={onCopyLink}>
            {t("copyLink")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 pb-2">
        <TextField label={t("name")} name="share-name" value={name} onChange={(event) => onNameChange(event.target.value)} maxLength={SHARE_NAME_MAX} placeholder={t("namePlaceholder")} helper={t("optional")} />
        <div className="flex flex-col gap-2">
          <span className="text-small font-medium text-text-2">{t("whoSees")}</span>
          <VisibilityPicker value={session.status === "signedIn" ? visibility : "Link"} onChange={choose} busy={session.status === "loading"} />
        </div>
        {asking ? (
          <Alert
            tone="info"
            title={t("signIn.title")}
            action={
              <Button href={loginHref(builderPath)} size="sm">
                {t("signIn.action")}
              </Button>
            }
          >
            {t("signIn.body")}
          </Alert>
        ) : null}
        {shareFailed ? (
          <Alert tone="danger">{t("failed")}</Alert>
        ) : shared ? (
          <div className="flex flex-col gap-2">
            <Alert tone="success">{t(copiedKey(shared))}</Alert>
            <TextField label={t("linkLabel")} readOnly value={shared.url} dir="ltr" onFocus={(event) => event.currentTarget.select()} />
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
