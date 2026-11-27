"use client";

import { ChevronDown, Heart, LogOut, Package, SlidersHorizontal, User } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Accordion } from "@/components/ds/Accordion";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { Dialog } from "@/components/ds/Dialog";
import { Drawer } from "@/components/ds/Drawer";
import { DropdownMenu } from "@/components/ds/DropdownMenu";
import { Popover } from "@/components/ds/Popover";
import { Sheet } from "@/components/ds/Sheet";
import { KitBlock, KitSection } from "./KitSection";

export function KitOverlays() {
  const t = useTranslations("kit");
  const [dialog, setDialog] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [drawerStart, setDrawerStart] = useState(false);
  const [drawerEnd, setDrawerEnd] = useState(false);

  return (
    <KitSection id="overlays" title={t("section.overlays")}>
      <KitBlock title="Dialog" note={t("s.overlayNote")}>
        <Button variant="outline" onClick={() => setDialog(true)}>
          {t("s.openDialog")}
        </Button>
        <Dialog
          open={dialog}
          onClose={() => setDialog(false)}
          title={t("s.dialogTitle")}
          description={t("s.dialogText")}
          footer={
            <>
              <Button variant="outline" onClick={() => setDialog(false)}>
                {t("s.cancel")}
              </Button>
              <Button variant="danger" onClick={() => setDialog(false)}>
                {t("s.remove")}
              </Button>
            </>
          }
        />
      </KitBlock>

      <KitBlock title="ConfirmDialog · Sheet">
        <div className="flex flex-wrap gap-4">
          <Button variant="outline" onClick={() => setConfirm(true)}>
            {t("s.openDialog")}
          </Button>
          <Button variant="outline" onClick={() => setSheet(true)}>
            {t("s.filters")}
          </Button>
        </div>
        <ConfirmDialog
          open={confirm}
          onClose={() => setConfirm(false)}
          onConfirm={() => setConfirm(false)}
          title={t("s.dialogTitle")}
          description={t("s.dialogText")}
          confirmLabel={t("s.remove")}
        />
        <Sheet open={sheet} onClose={() => setSheet(false)} title={t("s.filters")} footer={<Button onClick={() => setSheet(false)}>{t("s.apply")}</Button>}>
          <p className="text-body text-text-2">{t("s.accordionContent")}</p>
        </Sheet>
      </KitBlock>

      <KitBlock title="Drawer">
        <div className="flex flex-wrap gap-4">
          <Button variant="outline" iconStart={SlidersHorizontal} onClick={() => setDrawerStart(true)}>
            {t("s.drawerStart")}
          </Button>
          <Button variant="outline" onClick={() => setDrawerEnd(true)}>
            {t("s.drawerEnd")}
          </Button>
        </div>
        <Drawer
          open={drawerStart}
          onClose={() => setDrawerStart(false)}
          side="start"
          title={t("s.filters")}
          footer={<Button fullWidth onClick={() => setDrawerStart(false)}>{t("s.apply")}</Button>}
        >
          <Accordion
            items={[
              { id: "brand", title: t("s.brand"), defaultOpen: true, content: t("s.accordionContent") },
              { id: "price", title: t("s.price"), content: t("s.accordionContent") }
            ]}
          />
        </Drawer>
        <Drawer open={drawerEnd} onClose={() => setDrawerEnd(false)} side="end" title={t("s.cart")}>
          <p className="text-body text-text-2">{t("s.emptyText")}</p>
        </Drawer>
      </KitBlock>

      <KitBlock title="DropdownMenu · Popover">
        <div className="flex flex-wrap items-start gap-4">
          <DropdownMenu
            trigger={(props) => (
              <Button variant="outline" iconEnd={ChevronDown} {...props}>
                {t("s.myAccount")}
              </Button>
            )}
            items={[
              { id: "profile", label: t("s.profile"), icon: User, href: "/" },
              { id: "orders", label: t("s.orders"), icon: Package, onSelect: () => undefined },
              { id: "wishlist", label: t("s.wishlist"), icon: Heart, disabled: true },
              { id: "signout", label: t("s.signOut"), icon: LogOut, tone: "danger", separatorBefore: true }
            ]}
          />
          <Popover trigger={(props) => <Button variant="outline" {...props}>{t("s.deliveryInfo")}</Button>}>
            <p className="text-body text-text-2">{t("s.popoverText")}</p>
          </Popover>
        </div>
      </KitBlock>
    </KitSection>
  );
}
