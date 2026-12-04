import { headers } from "next/headers";
import { actor, teacherAccess } from "@/server/security";
import { protectedPage } from "@/server/page";
import { journalScope } from "@/server/journal";
import { AppNav } from "../../app-nav";
import { Workspace } from "../../workspace";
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
    teacherAccess(a);
    return a;
  });
  const scope = await protectedPage(() => journalScope(a));
  // Одна группа и одна дисциплина — сразу открываем журнал.
  const only = scope.pairs?.length === 1 ? scope.pairs[0] : null;
  return (
    <main className="campus-shell journal-page">
      <AppNav role="TEACHER" active="/teacher/journal" />
      <Workspace>
        <header className="editorial-heading">
          <h1>Журнал</h1>
        </header>
        {scope.groups.length === 0 ? (
          <p className="journal-empty">
            Пока нет групп: деканат ещё не назначил вам занятия в расписании.
          </p>
        ) : (
          <JournalView
            scope={scope}
            basePath="/teacher/journal"
            initial={{ groupId: only?.groupId, subjectId: only?.subjectId, ...q }}
          />
        )}
      </Workspace>
    </main>
  );
}
