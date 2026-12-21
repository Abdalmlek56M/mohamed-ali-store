import { BRAND_DESCRIPTOR, BRAND_TITLE } from "@/lib/seo/brand";
import { ImageResponse } from "next/og";
import { siteOrigin } from "@/lib/seo/urls";

/** Default share image (linked from `openGraphBase`); product and build pages use their first photo instead. */
const size = { width: 1200, height: 630 };

// Latin text only: the OG image renderer does not shape Arabic. Uses the real monitor-M brand mark on #03080F.
export default function OpenGraphImage() {
  const host = new URL(siteOrigin()).host;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: 64,
          padding: 96,
          background: "#03080F",
          color: "#E8F1FB",
          borderBottom: "10px solid #1B8FFF"
        }}
      >
        <svg width="260" height="250" viewBox="240 190 490 470">
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <rect x="262" y="212" width="446" height="336" rx="40" stroke="#1B8FFF" strokeWidth="26" />
            <path d="M330 335V500M340 335L468 440M478 332L560 264" stroke="#1B8FFF" strokeWidth="34" />
            <path d="M442 495L612 330L626 336V500M502 500L578 432" stroke="#86DCFF" strokeWidth="34" />
          </g>
          <path d="M478 548h22v66h-22zM362 614h252l26 32H336z" fill="#1B8FFF" />
        </svg>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ fontSize: 88, fontWeight: 900, letterSpacing: 1, color: "#1B8FFF", lineHeight: 1.05 }}>
            {BRAND_TITLE.toUpperCase()}
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: 8, color: "#86DCFF" }}>
            {BRAND_DESCRIPTOR.toUpperCase()}
          </div>
          <div style={{ fontSize: 32, color: "#E8F1FB", marginTop: 12 }}>
            New &amp; used PC hardware · Ready builds
          </div>
          <div style={{ fontSize: 28, color: "#8CA3BE" }}>{host}</div>
        </div>
      </div>
    ),
    size
  );
}
