import Link from "next/link";
import { headers } from "next/headers";
import { actor, teacherAccess } from "@/server/security";
import { protectedPage } from "@/server/page";
import { readTeacherHome } from "@/server/teacher";
import { AppNav } from "../app-nav";
import { Workspace } from "../workspace";
export const dynamic = "force-dynamic";

const WEEKDAYS = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
const dayTitle = (day: string) => {
  const d = new Date(day + "T12:00:00Z");
  return `${WEEKDAYS[d.getUTCDay()]}, ${day.slice(8, 10)}.${day.slice(5, 7)}`;
};
type Item = Awaited<ReturnType<typeof readTeacherHome>>["todayLessons"][number];

function journalHref(l: Item, group: { id: string }) {
  const q = new URLSearchParams({ groupId: group.id, subjectId: l.subjectId ?? "", entry: l.id });
  const month = l.day.slice(0, 8);
  const [y, m] = l.day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  q.set("from", month + "01");
  q.set("to", month + String(last).padStart(2, "0"));
  return "/teacher/journal?" + q;
}

function LessonCard({ l, today }: { l: Item; today: boolean }) {
  return (
    <li className="teacher-lesson" data-marked={l.marked ? "" : undefined}>
      <span className="teacher-time">
        <strong>{l.start}</strong>
        <small>{l.end}</small>
      </span>
      <span className="teacher-body">
        <strong>{l.title}</strong>
        <small>
          {l.groups.map((g) => g.name).join(", ")}
          {l.room ? ` · ${l.room}` : ""}
        </small>
      </span>
      {l.subjectId && (today ? l.started : true) && (
        <span className="teacher-actions">
          {l.groups.map((g) => (
            <Link key={g.id} className="button" href={journalHref(l, g)}>
              {l.marked ? "Журнал" : "Отметить"}
              {l.groups.length > 1 ? ` · ${g.name}` : ""}
            </Link>
          ))}
        </span>
      )}
    </li>
  );
}

export default async function Page() {
  const a = await protectedPage(async () => {
    const a = await actor(await headers());
    teacherAccess(a);
    return a;
  });
  const home = await protectedPage(() => readTeacherHome(a));
  const days = [...new Set(home.upcoming.map((l) => l.day))];
  return (
    <main className="campus-shell teacher-home">
      <AppNav role="TEACHER" active="/teacher" />
      <Workspace>
        <header className="editorial-heading">
          <h1>Здравствуйте, {a.user.name.split(" ")[0]}</h1>
          <p>{dayTitle(home.today)}</p>
        </header>
        {home.unmarked.length > 0 && (
          <section className="paper-card teacher-unmarked" aria-labelledby="unmarked-title">
            <h2 id="unmarked-title">Не отмечено: {home.unmarked.length}</h2>
            <p>Прошедшие пары без отметок посещаемости. Отметить можно в течение 7 дней.</p>
            <ul className="teacher-list">
              {home.unmarked.slice(0, 5).map((l) => (
                <LessonCard key={l.id} l={{ ...l, start: `${l.day.slice(8, 10)}.${l.day.slice(5, 7)}`, end: l.start }} today={false} />
              ))}
            </ul>
          </section>
        )}
        <section aria-labelledby="today-title">
          <h2 id="today-title" className="teacher-section-title">
            Сегодня
          </h2>
          {home.todayLessons.length === 0 ? (
            <p className="journal-empty">Сегодня пар нет.</p>
          ) : (
            <ul className="teacher-list">
              {home.todayLessons.map((l) => (
                <LessonCard key={l.id} l={l} today />
              ))}
            </ul>
          )}
        </section>
        {days.length > 0 && (
          <section aria-labelledby="week-title">
            <h2 id="week-title" className="teacher-section-title">
              На неделе
            </h2>
            {days.map((d) => (
              <div key={d} className="teacher-day">
                <h3>{dayTitle(d)}</h3>
                <ul className="teacher-list">
                  {home.upcoming
                    .filter((l) => l.day === d)
                    .map((l) => (
                      <li key={l.id} className="teacher-lesson is-compact">
                        <span className="teacher-time">
                          <strong>{l.start}</strong>
                          <small>{l.end}</small>
                        </span>
                        <span className="teacher-body">
                          <strong>{l.title}</strong>
                          <small>
                            {l.groups.map((g) => g.name).join(", ")}
                            {l.room ? ` · ${l.room}` : ""}
                          </small>
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </section>
        )}
      </Workspace>
    </main>
  );
}
