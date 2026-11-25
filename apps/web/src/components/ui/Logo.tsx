import { useTranslations } from "next-intl";

/** The store mark (a monitor) with the short store name, drawn in the current text colour; the mark keeps its own blues. */
export function Logo({ width = 128 }: { width?: number }) {
  const t = useTranslations("meta");
  const mark = Math.round(width * 0.3);
  return (
    <span className="inline-flex shrink-0 items-center gap-2 font-bold leading-none" style={{ fontSize: Math.round(width * 0.15) }}>
      <svg width={mark} height={mark} viewBox="235 175 500 500" aria-hidden="true" className="shrink-0">
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x="262" y="212" width="446" height="336" rx="40" stroke="#1B8FFF" strokeWidth="26" />
          <path d="M330 335V500M340 335L468 440M478 332L560 264" stroke="#1B8FFF" strokeWidth="34" />
          <path d="M442 495L612 330L626 336V500M502 500L578 432" stroke="#86DCFF" strokeWidth="34" />
        </g>
        <path d="M478 548h22v66h-22zM362 614h252l26 32H336z" fill="#1B8FFF" />
      </svg>
      <span>{t("shortName")}</span>
    </span>
  );
}
