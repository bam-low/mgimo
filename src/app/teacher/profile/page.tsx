import { headers } from "next/headers";
import { actor, teacherAccess } from "@/server/security";
import { protectedPage } from "@/server/page";
import { AppNav } from "../../app-nav";
import { Workspace } from "../../workspace";
import { RenameSelfForm } from "../../access-forms";
import { CalendarLink } from "../../calendar-link";
import { hasCalendarLink } from "@/server/calendar";
export const dynamic = "force-dynamic";

export default async function Page() {
  const a = await protectedPage(async () => {
    const a = await actor(await headers());
    teacherAccess(a);
    return a;
  });
  const [firstName = "", ...rest] = a.user.name.split(" ");
  const calendar = await protectedPage(() => hasCalendarLink(a));
  return (
    <main className="campus-shell student-profile">
      <AppNav role="TEACHER" active="/teacher/profile" />
      <Workspace>
        <header className="editorial-heading">
          <h1>Профиль</h1>
        </header>
        <section className="paper-card profile-data">
          <dl>
            <div>
              <dt>ФИО</dt>
              <dd>{a.user.name}</dd>
            </div>
            <div>
              <dt>В расписании</dt>
              <dd>{a.membership.teacher?.name}</dd>
            </div>
            <div>
              <dt>Организация</dt>
              <dd>{a.membership.university.name}</dd>
            </div>
            <div>
              <dt>Эл. почта</dt>
              <dd>{a.user.email}</dd>
            </div>
          </dl>
          <RenameSelfForm firstName={firstName} lastName={rest.join(" ")} />
          <p className="profile-hint">Забыли пароль — попросите в администрации ссылку для смены пароля.</p>
        </section>
        <CalendarLink active={calendar} />
      </Workspace>
    </main>
  );
}
