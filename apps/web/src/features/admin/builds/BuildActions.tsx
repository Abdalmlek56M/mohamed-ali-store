"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formMessage } from "../form-message";
import { ConfirmDialog } from "../kit/ConfirmDialog";
import { FormMessage } from "../kit/PageHeader";
import { BuildCopiesDialog } from "./BuildCopiesDialog";
import { transitionBuild, type BuildTransition } from "./builds-api";
import { canDisassemble, canPublish, canUnpublish } from "./build-rules";
import { useBuildAction, type BuildActionProps } from "./use-build-action";
import { ClipboardIcon, EyeIcon, UndoIcon, UnlinkIcon, UploadIcon } from "@/components/ds/icons";
import { Button, buttonClass, buttonIconSize } from "../kit/Button";

/** Publish / unpublish / disassemble (disassemble confirms: every part goes back to stock), and "preview in store" for a published build. */
export function BuildActions({ canEdit, ...action }: BuildActionProps & { canEdit: boolean }) {
  const t = useTranslations("admin.builds.actions");
  const { build } = action;
  const { submit, run } = useBuildAction(action);
  const [confirming, setConfirming] = useState(false);
  const [copying, setCopying] = useState(false);
  const go = (transition: BuildTransition) => run(() => transitionBuild(build.id, transition, build.rowVersion), t(`${transition}Done`));

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 items-stretch gap-2 sm:flex sm:flex-wrap sm:items-center max-sm:[&>*]:min-w-0 max-sm:[&>*]:px-2 max-sm:[&>*]:py-2 max-sm:[&>*]:text-small max-sm:[&>*]:whitespace-normal max-sm:[&>*]:text-center max-sm:[&>:only-child]:col-span-2">
        {build.status === "Published" ? (
          <Link href={`/builds/${build.code}`} target="_blank" className={buttonClass()}><EyeIcon size={buttonIconSize()} />{t("preview")}</Link>
        ) : null}
        {canEdit && canPublish(build) ? <Button variant="primary" icon={UploadIcon} loading={submit.busy} onClick={() => void go("publish")}>{t("publish")}</Button> : null}
        {canEdit && canUnpublish(build) ? <Button icon={UndoIcon} loading={submit.busy} onClick={() => void go("unpublish")}>{t("unpublish")}</Button> : null}
        {canEdit ? <Button icon={ClipboardIcon} onClick={() => setCopying(true)}>{t("copies")}</Button> : null}
        {canEdit && canDisassemble(build) ? <Button variant="dangerGhost" icon={UnlinkIcon} disabled={submit.busy} onClick={() => setConfirming(true)}>{t("disassemble")}</Button> : null}
      </div>
      <FormMessage message={formMessage(submit.errors)} />
      <ConfirmDialog
        open={confirming} title={t("disassembleTitle")} body={t("disassembleBody")} confirmLabel={t("disassemble")} danger
        onClose={() => setConfirming(false)}
        onConfirm={() => go("disassemble")}
      />
      {copying ? <BuildCopiesDialog build={build} onClose={() => setCopying(false)} /> : null}
      {submit.dialog}
    </div>
  );
}
