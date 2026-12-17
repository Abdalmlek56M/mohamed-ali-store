"use client";

import { useState } from "react";
import { resolveBrandLogo } from "@/features/home/brand-logo-rules";
import { mediaUrl } from "@/lib/media";

/**
 * A brand's official logo mark (uses crisp bundled SVGs and ignores old demo-seeded placeholder rectangles).
 * Renders nothing when no clean logo exists, keeping the layout balanced with zero empty frames.
 */
export function BrandMark({
  logoStorageKey,
  slug = "",
  name = "",
  size = "md",
  className = ""
}: {
  logoStorageKey: string | null;
  slug?: string;
  name?: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const uploadedUrl = logoStorageKey ? mediaUrl(logoStorageKey) : undefined;
  const src = resolveBrandLogo(slug, name, logoStorageKey, uploadedUrl);
  if (!src || failed) return null;
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-lg bg-surface-2/70 px-2 ${size === "sm" ? "h-6" : "h-8"}${className ? ` ${className}` : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- serves bundled SVGs and same-origin API media */}
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className={`w-auto max-w-16 object-contain ${size === "sm" ? "h-3.5" : "h-4.5"}`}
      />
    </span>
  );
}
