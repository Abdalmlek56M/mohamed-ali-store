import { useTranslations } from "next-intl";
import { KitActions } from "./KitActions";
import { KitControls } from "./KitControls";
import { KitDisplay } from "./KitDisplay";
import { KitFeedback } from "./KitFeedback";
import { KitFoundations } from "./KitFoundations";
import { KitForms } from "./KitForms";
import { KitNavigation } from "./KitNavigation";
import { KitOverlays } from "./KitOverlays";
import { KitSection } from "./KitSection";

const SECTIONS = ["foundations", "actions", "forms", "display", "navigation", "feedback", "overlays", "commerce", "bars", "admin"] as const;
const PART_TWO = ["commerce", "bars", "admin"] as const;

/** `/[locale]/kit`: every design-system token, component, variant and state, built only from `components/ds`. */
export function KitShowcase() {
  const t = useTranslations("kit");
  return (
    <div className="mx-auto flex w-full max-w-360 flex-col gap-8 px-4 py-8 md:px-6 lg:flex-row lg:px-8">
      <nav aria-label={t("index")} className="lg:sticky lg:top-6 lg:w-52 lg:shrink-0 lg:self-start">
        <p className="mb-2 hidden text-overline uppercase text-text-3 lg:block">{t("index")}</p>
        <ul className="flex flex-wrap gap-1 lg:flex-col">
          {SECTIONS.map((id) => (
            <li key={id}>
              <a href={`#${id}`} className="block rounded-sm px-3 py-1.5 text-body text-text-2 transition-colors duration-120 ease-standard hover:bg-surface-3 hover:text-text">
                {t(`section.${id}`)}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <main className="min-w-0 flex-1">
        <header className="mb-10 flex flex-col gap-4">
          <h1 className="font-display text-h1 text-text">{t("title")}</h1>
          <p className="max-w-prose text-body-lg text-text-2">{t("lead")}</p>
          <KitControls />
        </header>

        <KitFoundations />
        <KitActions />
        <KitForms />
        <KitDisplay />
        <KitNavigation />
        <KitFeedback />
        <KitOverlays />
        {PART_TWO.map((id) => (
          <KitSection key={id} id={id} title={t(`section.${id}`)}>
            <p className="rounded-md border border-dashed border-border-strong p-6 text-body text-text-3">{t("partTwo")}</p>
          </KitSection>
        ))}
      </main>
    </div>
  );
}
