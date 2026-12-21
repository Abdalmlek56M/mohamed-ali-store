import { ImageOff } from "lucide-react";
import { ProductPhoto } from "@/components/ds/ProductPhoto";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { mediaUrl } from "@/lib/media";

interface PartPhotoProps {
  storageKey: string | null;
  /** `next/image` sizes of the tile. */
  sizes: string;
  /** Size and shape of the tile (the white photo tile is always `bg-photo`). */
  className: string;
}

/** A part's photo on the white `photo` tile, contained and never cropped; a neutral icon when the part has none. */
export function PartPhoto({ storageKey, sizes, className }: PartPhotoProps) {
  return (
    <span className={cx("relative block shrink-0 overflow-hidden bg-photo", className)}>
      {storageKey ? (
        <ProductPhoto src={mediaUrl(storageKey)} alt="" fill sizes={sizes} className="object-contain p-1.5" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-text-3">
          <ImageOff className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </span>
      )}
    </span>
  );
}
