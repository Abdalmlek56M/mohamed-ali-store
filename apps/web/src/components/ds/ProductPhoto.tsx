"use client";

import Image from "next/image";
import { ImageOff } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { ICON_STROKE } from "./variants";

type PhotoProps = {
  src: string;
  alt: string;
  fallbackSrc?: string;
  className: string;
  style?: CSSProperties;
  loading?: "lazy" | "eager";
  sizes?: string;
  fill?: boolean;
};

/** A failed detail image can use its thumbnail. Tiles never request the full original. */
export function ProductPhoto(props: PhotoProps) {
  return <PhotoAttempt key={props.src} {...props} />;
}

function PhotoAttempt({ src, alt, fallbackSrc, fill, ...props }: PhotoProps) {
  const [attempt, setAttempt] = useState(0);
  const source = attempt === 0 ? src : attempt === 1 && fallbackSrc !== src ? fallbackSrc : null;
  if (!source) {
    return (
      <span className="flex size-full items-center justify-center text-text-3" role={alt ? "img" : undefined} aria-label={alt || undefined} aria-hidden={!alt}>
        <ImageOff className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
      </span>
    );
  }
  const onError = () => setAttempt(attempt + 1);
  if (fill) return <Image key={source} src={source} alt={alt} fill onError={onError} {...props} />;
  // eslint-disable-next-line @next/next/no-img-element -- intrinsic dimensions preserve camera photo proportions and rounded corners
  return <img key={source} src={source} alt={alt} decoding="async" onError={onError} {...props} />;
}
