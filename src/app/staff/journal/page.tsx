import { headers } from "next/headers";
import { actor, staff } from "@/server/security";
import { protectedPage } from "@/server/page";
import { journalScope } from "@/server/journal";
import { AppNav } from "../../app-nav";
import { Workspace } from "../../workspace";
import { StaffGradeTabs } from "../../staff-grade-tabs";
import { JournalView } from "../../journal-view";
export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ groupId?: string; subjectId?: string; from?: string; to?: string; entry?: string }>;
}) {
  const q = await searchParams;
  const a = await protectedPage(async () => {
    const a = await actor(await headers());
    staff(a);
    return a;
  });
  const scope = await protectedPage(() => journalScope(a));
  return (
    <main className="campus-shell journal-page">
      <AppNav role="STAFF" active="/staff/grades" />
      <Workspace>
        <header className="editorial-heading">
          <h1>Журнал</h1>
        </header>
        <StaffGradeTabs active="journal" />
        <JournalView scope={scope} basePath="/staff/journal" initial={q} />
      </Workspace>
    </main>
  );
}
