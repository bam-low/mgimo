import { headers } from "next/headers";
import { actor, staff } from "@/server/security";
import { protectedPage } from "@/server/page";
import { organizationSettings, TIMEZONES } from "@/server/organization";
import { AppNav } from "../../app-nav";
import { Workspace } from "../../workspace";
import { OrgSettingsForm } from "../../org-settings-form";
export const dynamic = "force-dynamic";

export default async function Page() {
  const org = await protectedPage(async () => {
    const a = await actor(await headers());
    staff(a);
    return organizationSettings(a);
  });
  return (
    <main className="campus-shell">
      <AppNav role="STAFF" active="/staff/settings" />
      <Workspace>
        <header className="editorial-heading">
          <p className="eyebrow">{org.terms.office} / Настройки</p>
          <h1>Настройки организации</h1>
          <p>Название, логотип, цвет и разделы, которые видят учащиеся и сотрудники.</p>
        </header>
        <OrgSettingsForm
          initial={{
            version: org.version,
            name: org.name,
            tagline: org.customTagline,
            kind: org.kind,
            timezone: org.timezone,
            brandColor: org.brandColor,
            logo: org.logo,
            modules: org.modules,
          }}
          timezones={[...TIMEZONES]}
        />
      </Workspace>
    </main>
  );
}
