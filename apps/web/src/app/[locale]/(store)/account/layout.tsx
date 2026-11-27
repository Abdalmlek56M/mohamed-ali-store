import type { ReactNode } from "react";
import { AccountShell } from "@/features/account/AccountShell";
import { loadStorefront } from "@/lib/storefront";

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const storefront = await loadStorefront();
  return (
    <AccountShell englishEnabled={storefront.englishEnabled} warrantyEnabled={storefront.warrantyEnabled} buildSharingEnabled={storefront.buildSharingEnabled}>
      {children}
    </AccountShell>
  );
}
