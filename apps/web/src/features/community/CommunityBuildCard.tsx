import { Ban, Monitor } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { Schemas } from "@mas/api-client";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Price } from "@/components/ds/Price";
import { ICON_STROKE } from "@/components/ds/variants";
import { CATEGORY_LUCIDE } from "@/components/site/category-lucide";
import { categoryIconKey } from "@/lib/category-icon-rules";
import { parseUsage } from "@/lib/usage";
import { BuildReactions } from "./BuildReactions";

/** Parts listed on a card before "+n more". */
const SHOWN_PARTS = 5;

/** A customer's build in the gallery, on the favourites page or in the admin queue (with `actions`): name, who made it, the parts, the live total and the reactions. */
export function CommunityBuildCard({ build, actions }: { build: Schemas["CommunityBuildCard"]; actions?: ReactNode }) {
  const t = useTranslations("communityBuilds");
  const tu = useTranslations("usage");
  const usage = parseUsage(build.usage);
  const shown = build.parts.slice(0, SHOWN_PARTS);

  return (
    <article className="flex h-full w-full flex-col gap-4 rounded-md border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Monitor className="size-5 shrink-0 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <h3 dir="auto" className="truncate font-display text-h4 text-text [unicode-bidi:isolate]">
            {build.name?.trim() || t("untitled")}
          </h3>
        </div>
        {usage ? <Badge tone="brand">{tu(usage)}</Badge> : null}
      </div>

      {build.authorName ? <p className="text-caption text-text-3">{t("by", { name: build.authorName })}</p> : null}

      <ul className="flex flex-col gap-2 text-small">
        {shown.map((part) => {
          const Icon = CATEGORY_LUCIDE[categoryIconKey(part.slot.toLowerCase(), null)];
          return (
            <li key={`${part.slot}-${part.modelName}`} className="flex items-center gap-2.5">
              <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-surface-2 text-text-2">
                <Icon className="size-4" strokeWidth={ICON_STROKE} />
              </span>
              <span dir="ltr" className="min-w-0 truncate text-start font-medium text-text [unicode-bidi:isolate]">
                {part.modelName}
              </span>
            </li>
          );
        })}
        {build.parts.length > shown.length ? (
          <li className="ps-9 text-caption text-text-3">{t("moreParts", { count: build.parts.length - shown.length })}</li>
        ) : null}
      </ul>

      <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-border pt-3">
        <span className="text-small text-text-3">{t("total")}</span>
        <Price amount={build.total} size="md" />
      </div>

      {!build.canOrder ? (
        <Badge tone="neutral" icon={Ban} className="self-start">
          {t("unavailable")}
        </Badge>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <BuildReactions token={build.token} initial={build.reactions} />
        {actions ?? (
          <Button href={`/b/${encodeURIComponent(build.token)}`} variant="outline" size="sm">
            {t("open")}
          </Button>
        )}
      </div>
    </article>
  );
}
