import { headers } from "next/headers";
import Link from "next/link";
import { actor, staff } from "@/server/security";
import { protectedPage } from "@/server/page";
import { accessOverview, groupPeople } from "@/server/access";
import { db } from "@/server/db";
import { AppNav } from "../../app-nav";
import { Workspace } from "../../workspace";
import { StaffPeopleTabs } from "../../staff-people-tabs";
import { AutoSubmitSelect } from "../../auto-submit-select";
import {
  GroupInviteForm,
  LinkButton,
  RenameForm,
  StudentImport,
} from "../../access-forms";
export const dynamic = "force-dynamic";

const kindLabel = {
  GROUP_INVITE: "Группа",
  STUDENT_INVITE: "Студент",
  TEACHER_INVITE: "Преподаватель",
  STAFF_INVITE: "Сотрудник",
  PASSWORD_RESET: "Смена пароля",
} as const;
const date = (iso: string) => new Date(iso).toLocaleDateString("ru-RU");

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ groupId?: string }>;
}) {
  const q = await searchParams;
  const a = await protectedPage(async () => {
    const a = await actor(await headers());
    staff(a);
    return a;
  });
  const overview = await protectedPage(() => accessOverview(a));
  const groups = await protectedPage(() =>
    db.studentGroup.findMany({
      where: {
        active: true,
        program: { active: true, faculty: { active: true, universityId: a.membership.universityId } },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
    }),
  );
  const people = q.groupId ? await protectedPage(() => groupPeople(a, q.groupId!)) : null;
  return (
    <main className="panel campus-shell access-page">
      <AppNav role="STAFF" active="/staff" />
      <Workspace>
        <header className="editorial-heading">
          <div>
            <h1>Приглашения и доступ</h1>
            <p>Ссылки для регистрации, импорт списка, смена пароля и ФИО.</p>
          </div>
        </header>
        <StaffPeopleTabs active="access" />

        <section className="access-grid" aria-label="Пригласить студентов">
          <article className="paper-card">
            <h2>Ссылка для группы</h2>
            <p className="access-hint">
              Одна ссылка на всю группу: отправьте её в чат группы. Каждый сам введёт ФИО, почту и
              пароль и сразу попадёт в группу.
            </p>
            <GroupInviteForm groups={groups} />
          </article>
          <article className="paper-card">
            <h2>Список из таблицы</h2>
            <p className="access-hint">
              Личные ссылки для каждого студента: ФИО и почта уже заполнены.
            </p>
            <StudentImport />
          </article>
        </section>

        <section className="paper-card" aria-labelledby="teachers-title">
          <h2 id="teachers-title">Преподаватели</h2>
          {overview.teachers.length === 0 ? (
            <p className="access-hint">
              Сначала добавьте преподавателей в{" "}
              <Link href="/staff/schedule/resources">справочник расписания</Link>.
            </p>
          ) : (
            <ul className="access-list">
              {overview.teachers
                .filter((t) => t.active || t.account)
                .map((t) => (
                  <li key={t.id}>
                    <span>
                      <strong>{t.name}</strong>
                      <small>
                        {t.account ? `Аккаунт: ${t.account.email}` : "Аккаунта пока нет"}
                      </small>
                    </span>
                    {t.account ? (
                      <LinkButton
                        label="Ссылка для смены пароля"
                        title="Ссылка для смены пароля"
                        body={{ action: "PASSWORD_RESET", membershipId: t.account.membershipId }}
                      />
                    ) : (
                      <LinkButton
                        label="Пригласить"
                        title={`Приглашение для ${t.name}`}
                        className=""
                        body={{ action: "TEACHER_INVITE", teacherId: t.id, days: 14 }}
                      />
                    )}
                  </li>
                ))}
            </ul>
          )}
        </section>

        <section className="paper-card" aria-labelledby="staff-title">
          <h2 id="staff-title">Сотрудники</h2>
          <ul className="access-list">
            {overview.staff.map((s) => (
              <li key={s.membershipId}>
                <span>
                  <strong>{s.name}</strong>
                  <small>{s.email}{s.self ? " · это вы" : ""}</small>
                </span>
                {!s.self && (
                  <LinkButton
                    label="Ссылка для смены пароля"
                    title="Ссылка для смены пароля"
                    body={{ action: "PASSWORD_RESET", membershipId: s.membershipId }}
                  />
                )}
              </li>
            ))}
          </ul>
          <LinkButton
            label="Пригласить сотрудника"
            title="Приглашение сотрудника"
            className=""
            body={{ action: "STAFF_INVITE", days: 7 }}
          />
        </section>

        <section className="paper-card" aria-labelledby="students-title">
          <h2 id="students-title">Студенты: пароль и ФИО</h2>
          <form className="access-filter" action="/staff/access">
            <label>
              Группа
              <AutoSubmitSelect name="groupId" defaultValue={q.groupId ?? ""}>
                <option value="">Выберите группу</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </AutoSubmitSelect>
            </label>
            <noscript>
              <button>Показать</button>
            </noscript>
          </form>
          {people &&
            (people.length === 0 ? (
              <p className="access-hint">В группе пока нет студентов.</p>
            ) : (
              <ul className="access-list">
                {people.map((p) => (
                  <li key={p.membershipId}>
                    <details className="access-person">
                      <summary>
                        <strong>
                          {p.lastName} {p.firstName}
                        </strong>
                        <small>{p.email}</small>
                      </summary>
                      <RenameForm
                        membershipId={p.membershipId}
                        firstName={p.firstName}
                        lastName={p.lastName}
                      />
                      {p.active && (
                        <LinkButton
                          label="Ссылка для смены пароля"
                          title="Ссылка для смены пароля"
                          body={{ action: "PASSWORD_RESET", membershipId: p.membershipId }}
                        />
                      )}
                    </details>
                  </li>
                ))}
              </ul>
            ))}
        </section>

        <section className="paper-card" aria-labelledby="links-title">
          <h2 id="links-title">Действующие ссылки</h2>
          {overview.links.length === 0 ? (
            <p className="access-hint">Неиспользованных ссылок нет.</p>
          ) : (
            <ul className="access-list">
              {overview.links.map((l) => (
                <li key={l.id}>
                  <span>
                    <strong>
                      {kindLabel[l.kind]}
                      {": "}
                      {l.person ?? l.teacher ?? l.group ?? "новый сотрудник"}
                    </strong>
                    <small>
                      {l.kind === "GROUP_INVITE"
                        ? `${l.group} · использовано ${l.uses} из ${l.maxUses}`
                        : l.email ?? ""}
                      {" · до "}
                      {date(l.expiresAt)}
                    </small>
                  </span>
                  <span className="access-actions">
                    <LinkButton
                      label="Новая ссылка"
                      title="Новая ссылка (старая отозвана)"
                      body={{ action: "REISSUE", linkId: l.id }}
                    />
                    <LinkButton
                      label="Отозвать"
                      body={{ action: "REVOKE", linkId: l.id }}
                      confirmText="Отозвать ссылку? Ею больше нельзя будет воспользоваться."
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </Workspace>
    </main>
  );
}
