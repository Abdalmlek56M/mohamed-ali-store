import { ArrowRight, Heart, MessageCircle, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button, type ButtonVariant } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { KitBlock, KitCell, KitSection } from "./KitSection";

const VARIANTS: ButtonVariant[] = ["primary", "secondary", "outline", "ghost", "danger", "link", "whatsapp"];

export function KitActions() {
  const t = useTranslations("kit");
  return (
    <KitSection id="actions" title={t("section.actions")}>
      <KitBlock title="Button" note={t("hoverHint")}>
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-full text-start">
            <thead>
              <tr className="border-b border-border bg-surface-2 text-caption text-text-3">
                <th className="p-3 text-start font-medium" />
                <th className="p-3 text-start font-medium">{t("state.default")}</th>
                <th className="p-3 text-start font-medium">{t("state.disabled")}</th>
                <th className="p-3 text-start font-medium">{t("state.loading")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {VARIANTS.map((variant) => (
                <tr key={variant}>
                  <th scope="row" dir="ltr" className="p-3 text-start font-mono text-caption font-medium text-text-3">
                    {variant}
                  </th>
                  <td className="p-3">
                    <Button variant={variant}>{t("s.addToCart")}</Button>
                  </td>
                  <td className="p-3">
                    <Button variant={variant} disabled>
                      {t("s.addToCart")}
                    </Button>
                  </td>
                  <td className="p-3">
                    <Button variant={variant} loading>
                      {t("s.addToCart")}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </KitBlock>

      <KitBlock title={t("actions.sizes")}>
        <div className="flex flex-wrap items-center gap-4">
          <Button size="sm">{t("s.addToCart")}</Button>
          <Button size="md">{t("s.addToCart")}</Button>
          <Button size="lg">{t("s.addToCart")}</Button>
        </div>
      </KitBlock>

      <KitBlock title={t("actions.icons")}>
        <div className="flex flex-wrap items-center gap-4">
          <Button iconStart={ShoppingCart}>{t("s.addToCart")}</Button>
          <Button iconEnd={ArrowRight} flipIconEnd variant="outline">
            {t("s.continue")}
          </Button>
          <Button iconStart={Trash2} variant="danger">
            {t("s.remove")}
          </Button>
          <Button iconStart={MessageCircle} variant="whatsapp">
            {t("s.whatsapp")}
          </Button>
          <Button href="/" variant="link" iconEnd={ArrowRight} flipIconEnd>
            {t("s.viewAll")}
          </Button>
        </div>
      </KitBlock>

      <KitBlock title={t("actions.layout")}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <KitCell caption="fullWidth">
            <Button fullWidth size="lg" iconStart={ShoppingCart}>
              {t("s.addToCart")}
            </Button>
          </KitCell>
          <KitCell caption={t("actions.asLink")}>
            <Button href="/" variant="outline" fullWidth>
              {t("s.home")}
            </Button>
          </KitCell>
          <KitCell caption={`${t("actions.asLink")} · ${t("state.disabled")}`}>
            <Button href="/" variant="outline" fullWidth disabled>
              {t("s.home")}
            </Button>
          </KitCell>
        </div>
      </KitBlock>

      <KitBlock title="IconButton">
        <div className="flex flex-wrap items-center gap-4">
          <IconButton icon={Heart} label={t("s.wishlist")} variant="ghost" />
          <IconButton icon={Heart} label={t("s.wishlist")} variant="outline" />
          <IconButton icon={Plus} label={t("s.add")} variant="primary" />
          <IconButton icon={ShoppingCart} label={t("s.cart")} variant="secondary" count={3} />
          <IconButton icon={ShoppingCart} label={t("s.cart")} variant="outline" count={120} />
          <IconButton icon={Trash2} label={t("s.remove")} variant="danger" />
          <IconButton icon={Heart} label={t("s.wishlist")} variant="outline" disabled />
          <IconButton icon={Heart} label={t("s.wishlist")} variant="outline" size="sm" />
          <IconButton icon={Heart} label={t("s.wishlist")} variant="outline" size="lg" />
        </div>
      </KitBlock>
    </KitSection>
  );
}
