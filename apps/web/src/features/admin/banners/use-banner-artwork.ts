import { useEffect, useRef, useState } from "react";
import type { ArtworkDraft } from "./banner-draft-rules";
import type { BannerTargetDevice } from "./banner-rules";

/** Object URLs live only for the current edit. Never send a file on preview. */
export function useBannerArtwork() {
  const urls = useRef<Partial<Record<BannerTargetDevice, string>>>({});
  const [draft, setDraft] = useState<ArtworkDraft<{ file: File; url: string }>>({});
  useEffect(() => {
    const active = urls.current;
    return () => Object.values(active).forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function stage(device: BannerTargetDevice, file: File | null | undefined) {
    const previous = urls.current[device];
    if (previous) URL.revokeObjectURL(previous);
    delete urls.current[device];
    const entry = file ? { file, url: URL.createObjectURL(file) } : file;
    if (entry) urls.current[device] = entry.url;
    setDraft((old) => ({ ...old, [device]: entry }));
  }

  function clear() {
    stage("desktop", undefined);
    stage("mobile", undefined);
  }
  return { draft, stage, clear, changed: draft.desktop !== undefined || draft.mobile !== undefined };
}
