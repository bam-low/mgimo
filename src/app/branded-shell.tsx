import type { ReactNode } from "react";
import { publicOrg } from "@/server/organization";
import { PublicShell } from "./public-shell";
import { BrandStyle } from "./brand-style";

/** Публичные страницы с названием, логотипом и цветом организации. */
export async function BrandedShell({ children, landing }: { children: ReactNode; landing?: boolean }) {
  const org = await publicOrg();
  return (
    <>
      <BrandStyle org={org} />
      <PublicShell
        landing={landing}
        brand={
          org && {
            name: org.name,
            tagline: org.tagline,
            logo: org.logo,
            officeWith: org.terms.officeWith,
            hero: org.terms.hero,
          }
        }
      >
        {children}
      </PublicShell>
    </>
  );
}
