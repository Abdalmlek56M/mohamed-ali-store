import type { MediaAsset } from "./media-api";

export const mediaFieldsByLanguage = [
  ["titleAr", "titleEn", 200], ["altAr", "altEn", 300], ["captionAr", "captionEn", 500]
] as const;

export function mediaDraft(asset: MediaAsset | null) {
  return {
    titleAr: asset?.titleAr ?? "", titleEn: asset?.titleEn ?? "",
    altAr: asset?.altAr ?? "", altEn: asset?.altEn ?? "",
    captionAr: asset?.captionAr ?? "", captionEn: asset?.captionEn ?? "",
    tags: asset?.tags.join(", ") ?? ""
  };
}
export type MediaDraft = ReturnType<typeof mediaDraft>;

function tags(text: string) {
  const distinct = new Map<string, string>();
  for (const tag of text.normalize().split(/[,،]/).map(value => value.trim()).filter(Boolean)) {
    if (!distinct.has(tag.toLowerCase())) distinct.set(tag.toLowerCase(), tag);
  }
  return [...distinct.values()];
}

export function mediaFields(draft: MediaDraft) {
  return { ...draft, tags: tags(draft.tags).join(",") };
}

export function mediaIssue(draft: MediaDraft) {
  if (Object.values(draft).some(value => /[<>]/.test(value))) return "plain";
  if (!(draft.titleAr.trim() || draft.titleEn.trim()) || !(draft.altAr.trim() || draft.altEn.trim())) return "required";
  const values = tags(draft.tags);
  if (values.length > 10 || values.some(value => value.length > 32)) return "tagHint";
  return null;
}

export function acceptedImage(file: Pick<File, "type" | "size">) {
  return ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size > 0 && file.size <= 12 * 1024 * 1024;
}
