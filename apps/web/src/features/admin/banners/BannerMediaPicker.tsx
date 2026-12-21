"use client";

import { Images } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ds/Button";
import { Drawer } from "@/components/ds/Drawer";
import { mediaUrl } from "@/lib/media";
import { MediaBrowser } from "../media/MediaLibrary";
import type { MediaAsset } from "../media/media-api";
import { usePermissions } from "../use-permissions";
import type { BannerTargetDevice } from "./banner-rules";

export function BannerMediaPicker({ device, disabled, onPick }: {
  device: BannerTargetDevice;
  disabled: boolean;
  onPick: (file: File) => void;
}) {
  const { has } = usePermissions();
  const t = useTranslations("admin.media");
  const [state, setState] = useState<"closed" | "open" | "loading" | "failed">("closed");
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  if (!has("Catalog.ManageMedia")) return null;

  function close() {
    current.current?.abort();
    current.current = null;
    setState("closed");
  }

  async function pick(asset: MediaAsset) {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setState("loading");
    try {
      const response = await fetch(mediaUrl(asset.storageKey), { signal: controller.signal });
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      if (!["image/png", "image/jpeg", "image/webp"].includes(blob.type)) throw new Error();
      if (controller.signal.aborted) return;
      close();
      onPick(new File([blob], device + "." + blob.type.split("/")[1], { type: blob.type }));
    } catch {
      if (!controller.signal.aborted) {
        current.current = null;
        setState("failed");
      }
    }
  }

  return (
    <>
      <Button type="button" size="sm" variant="ghost" iconStart={Images} disabled={disabled} onClick={() => setState("open")}>
        {t("pickBanner")}
      </Button>
      {state !== "closed" && (
        <Drawer open wide onClose={close} title={t("title")}>
          {state === "failed" && <p role="alert" className="text-small text-danger-ink">{t("copyFailed")}</p>}
          {state === "loading" && <p role="status" className="text-small text-text">{t("copying")}</p>}
          <div inert={state === "loading"}><MediaBrowser onPick={pick} /></div>
        </Drawer>
      )}
    </>
  );
}
