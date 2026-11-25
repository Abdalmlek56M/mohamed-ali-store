import type { StorefrontData } from "@/lib/storefront";

/**
 * Optional slim announcement banner above the header.
 * Renders ONLY when `storefront.announcementText` is configured in store settings (API) — never hardcoded, never looping.
 */
export function TopBar({ storefront }: { storefront: StorefrontData }) {
  if (!storefront.announcementText) return null;

  return (
    <div className="border-b border-line bg-panel-raised text-xs font-semibold text-fg">
      <div className="shell flex min-h-8 items-center justify-center py-1 text-center">
        <span>{storefront.announcementText}</span>
      </div>
    </div>
  );
}
