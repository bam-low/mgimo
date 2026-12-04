import { beforeAll, it, expect, describe } from "vitest";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { db } from "../src/server/db";
import { auth } from "../src/server/auth";
import { actor } from "../src/server/security";
import { homeFor } from "../src/server/page";
import {
  changeAccess,
  inspectLink,
  acceptInvite,
  resetPassword,
  renameSelf,
} from "../src/server/access";
import { readJournal, saveJournal, readMyAttendance, journalScope } from "../src/server/journal";
import { readTeacherHome } from "../src/server/teacher";
import { readDebts } from "../src/server/debts";
import { dayKey, monday } from "../src/lib/schedule-time";

if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test"))
  throw Error("Dedicated test DB required");
const uni = "demo-university",
  origin = process.env.BETTER_AUTH_URL!;
type A = Awaited<ReturnType<typeof actor>>;
const H = () => new Headers({ origin, "content-type": "application/json" });
const tokenOf = (path: string) => path.split("/").pop()!;
const HOUR = 3_600_000,
  DAY = 24 * HOUR;

async function signIn(email: string, password: string) {
  const login = await auth.api.signInEmail({
    headers: new Headers({ origin }),
    body: { email, password },
    asResponse: true,
  });
  if (login.status !== 200) return null;
  const h = new Headers({
    origin,
    "content-type": "application/json",
    cookie: login.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  });
  return actor(h);
}
async function person(role: "STAFF" | "STUDENT", groupId = "group-1") {
  const id = randomUUID(),
    email = `${id}@example.test`,
    password = randomUUID() + randomUUID();
  await db.user.create({
    data: {
      id,
      name: "Тест Журнала",
      email,
      accounts: {
        create: {
          id: randomUUID(),
          accountId: id,
          providerId: "credential",
          password: await hashPassword(password),
        },
      },
      memberships: {
        create: {
          universityId: uni,
          role,
          status: "APPROVED",
          ...(role === "STUDENT"
            ? {
                profile: { create: { firstName: "Тест", lastName: "Студент-" + id.slice(0, 4) } },
                enrollments: {
                  create: {
                    groupId,
                    sourceId: "fixture-" + randomUUID(),
                    startedAt: new Date(Date.now() - 60 * DAY),
                  },
                },
              }
            : {}),
        },
      },
    },
  });
  return (await signIn(email, password))!;
}
async function join(path: string, over: Record<string, unknown> = {}) {
  const email = `${randomUUID()}@example.test`;
  const password = "Пароль-" + randomUUID();
  const r = await acceptInvite(
    {
      token: tokenOf(path),
      lastName: "Новикова",
      firstName: "Мария",
      email,
      password,
      consent: true,
      ...over,
    },
    H(),
  );
  return { ...r, email: (over.email as string) ?? email, password };
}

let staffA: A, student: A, outsider: A;
beforeAll(async () => {
  staffA = await person("STAFF");
  student = await person("STUDENT", "group-1");
  outsider = await person("STUDENT", "group-2");
});

describe("приглашения и сброс пароля", () => {
  it("групповая ссылка создаёт подтверждённого студента в группе и с согласием на ПДн", async () => {
    const link = await changeAccess(staffA, {
      action: "GROUP_INVITE",
      groupId: "group-1",
      days: 7,
      maxUses: 2,
    });
    const path = (link as { path: string }).path;
    expect(path).toMatch(/^\/join\/[\w-]{43}$/);
    const info = await inspectLink(tokenOf(path), "join");
    expect(info.kind).toBe("GROUP_INVITE");
    expect(info.group).toBeTruthy();
    const joined = await join(path);
    expect(joined.role).toBe("STUDENT");
    const a = await signIn(joined.email, joined.password);
    expect(a?.membership.status).toBe("APPROVED");
    expect(a?.membership.consentAt).toBeTruthy();
    expect(a?.membership.enrollments[0].groupId).toBe("group-1");
    expect(homeFor(a!)).toBe("/today");
    await join(path);
    // Лимит в 2 использования исчерпан.
    await expect(join(path)).rejects.toMatchObject({ status: 404 });
  });

  it("ссылку нельзя использовать после отзыва и после срока", async () => {
    const link = (await changeAccess(staffA, {
      action: "GROUP_INVITE",
      groupId: "group-1",
      days: 7,
      maxUses: 5,
    })) as { id: string; path: string };
    await changeAccess(staffA, { action: "REVOKE", linkId: link.id });
    await expect(inspectLink(tokenOf(link.path), "join")).rejects.toMatchObject({ status: 404 });
    const other = (await changeAccess(staffA, {
      action: "GROUP_INVITE",
      groupId: "group-1",
      days: 1,
      maxUses: 5,
    })) as { id: string; path: string };
    await db.accessLink.update({
      where: { id: other.id },
      data: { createdAt: new Date(Date.now() - 3 * DAY), expiresAt: new Date(Date.now() - DAY) },
    });
    await expect(join(other.path)).rejects.toMatchObject({ status: 404 });
    await expect(inspectLink("not-a-token", "join")).rejects.toMatchObject({ status: 404 });
  });

  it("существующая почта не создаёт второй аккаунт", async () => {
    const link = (await changeAccess(staffA, {
      action: "GROUP_INVITE",
      groupId: "group-1",
      days: 7,
      maxUses: 5,
    })) as { path: string };
    await expect(join(link.path, { email: staffA.user.email })).rejects.toMatchObject({
      status: 409,
    });
    expect(await db.user.count({ where: { email: staffA.user.email } })).toBe(1);
  });

  it("импорт списка: ошибки показываются построчно, при ошибках ничего не создаётся", async () => {
    const group = await db.studentGroup.findUniqueOrThrow({ where: { id: "group-1" } });
    const good = `${randomUUID().slice(0, 8)}@example.test`;
    const csv = [
      "Фамилия;Имя;Почта;Группа",
      `Иванова;Ольга;${good};${group.name.toUpperCase()}`,
      "Петров;Пётр;не-почта;" + group.name,
      `Сидоров;Сидор;${good};${group.name}`,
      "Кузнецов;Иван;ivan.k@example.test;Нет такой группы",
    ].join("\r\n");
    const preview = (await changeAccess(staffA, { action: "IMPORT_PREVIEW", csv })) as {
      rows: { line: number; errors: string[]; groupId: string | null }[];
    };
    expect(preview.rows).toHaveLength(4);
    expect(preview.rows[0].errors).toEqual([]);
    expect(preview.rows[0].groupId).toBe("group-1");
    expect(preview.rows[1].errors).toContain("почта");
    expect(preview.rows[2].errors.join()).toMatch(/повторяется/);
    expect(preview.rows[3].errors).toContain("группа не найдена");
    const before = await db.accessLink.count();
    await expect(changeAccess(staffA, { action: "IMPORT", csv, days: 14 })).rejects.toMatchObject({
      status: 409,
    });
    expect(await db.accessLink.count()).toBe(before);
    const ok = (await changeAccess(staffA, {
      action: "IMPORT",
      csv: `Иванова;Ольга;${good};${group.name}`,
      days: 14,
    })) as { links: { path: string; email: string }[] };
    expect(ok.links).toHaveLength(1);
    // Личное приглашение выписано на конкретную почту.
    await expect(join(ok.links[0].path, { email: "other@example.test" })).rejects.toMatchObject({
      status: 409,
    });
    const joined = await join(ok.links[0].path, { email: good, lastName: "Иванова", firstName: "Ольга" });
    expect(joined.role).toBe("STUDENT");
  });

  it("сброс пароля: новый пароль работает, старые входы завершаются, ссылка одноразовая", async () => {
    const s = await person("STUDENT");
    const link = (await changeAccess(staffA, {
      action: "PASSWORD_RESET",
      membershipId: s.membership.id,
    })) as { path: string };
    expect(link.path).toMatch(/^\/reset\//);
    await expect(inspectLink(tokenOf(link.path), "join")).rejects.toMatchObject({ status: 404 });
    expect(await db.session.count({ where: { userId: s.user.id } })).toBeGreaterThan(0);
    const password = "Новый-пароль-" + randomUUID();
    await resetPassword({ token: tokenOf(link.path), password });
    expect(await db.session.count({ where: { userId: s.user.id } })).toBe(0);
    expect(await signIn(s.user.email, password)).not.toBeNull();
    await expect(
      resetPassword({ token: tokenOf(link.path), password: "Ещё-один-пароль-123" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      changeAccess(staffA, { action: "PASSWORD_RESET", membershipId: staffA.membership.id }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("студент не может выдавать ссылки; ФИО меняется с записью в аудит", async () => {
    await expect(
      changeAccess(student, { action: "STAFF_INVITE", days: 3 }),
    ).rejects.toMatchObject({ status: 403 });
    await renameSelf(student, { lastName: "Орлова", firstName: "Дарья" });
    const p = await db.studentProfile.findUniqueOrThrow({
      where: { membershipId: student.membership.id },
    });
    expect([p.lastName, p.firstName]).toEqual(["Орлова", "Дарья"]);
    expect(
      await db.auditLog.count({ where: { targetId: student.membership.id, action: "NAME_CHANGED" } }),
    ).toBeGreaterThan(0);
  });
});

describe("преподаватель и журнал", () => {
  let teacherA: A, subjectId: string, semesterId: string, past: string, old: string, future: string;
  const lesson = async (startsAt: Date, groupId = "group-1", teacherId?: string) => {
    const id = randomUUID();
    await db.scheduleEntry.create({
      data: {
        id,
        universityId: uni,
        groupId,
        subjectId,
        teacherId,
        semesterId,
        slotDay: dayKey(startsAt, "Europe/Moscow"),
        title: "Журнал",
        startsAt,
        endsAt: new Date(startsAt.getTime() + 90 * 60000),
      },
    });
    return id;
  };
  beforeAll(async () => {
    subjectId = randomUUID();
    semesterId = randomUUID();
    const today = dayKey(new Date(), "Europe/Moscow");
    const shift = (n: number) => dayKey(new Date(Date.now() + n * DAY), "Europe/Moscow");
    await db.semester.create({
      data: {
        id: semesterId,
        universityId: uni,
        name: "Журнал " + semesterId.slice(0, 6),
        nameKey: "журнал " + semesterId,
        start: new Date(shift(-30) + "T00:00:00Z"),
        end: new Date(shift(30) + "T00:00:00Z"),
        anchor: new Date(monday(today) + "T00:00:00Z"),
        exclusions: [],
      },
    });
    await db.subject.create({ data: { id: subjectId, universityId: uni, name: "Тест журнала " + subjectId.slice(0, 4) } });
    const teacherId = randomUUID();
    await db.teacher.create({ data: { id: teacherId, universityId: uni, name: "Орлов П. С." } });
    const invite = (await changeAccess(staffA, {
      action: "TEACHER_INVITE",
      teacherId,
      days: 7,
    })) as { path: string };
    const joined = await join(invite.path, { lastName: "Орлов", firstName: "Павел" });
    expect(joined.role).toBe("TEACHER");
    teacherA = (await signIn(joined.email, joined.password))!;
    expect(teacherA.membership.teacher?.id).toBe(teacherId);
    expect(homeFor(teacherA)).toBe("/teacher");
    await expect(
      changeAccess(staffA, { action: "TEACHER_INVITE", teacherId, days: 7 }),
    ).rejects.toMatchObject({ status: 409 });
    past = await lesson(new Date(Date.now() - HOUR), "group-1", teacherId);
    old = await lesson(new Date(Date.now() - 8 * DAY), "group-1", teacherId);
    future = await lesson(new Date(Date.now() + DAY), "group-1", teacherId);
  });

  const save = (a: A, changes: unknown[]) =>
    saveJournal(a, { groupId: "group-1", subjectId, changes });

  it("преподаватель видит только свои группы и дисциплины", async () => {
    const scope = await journalScope(teacherA);
    expect(scope.pairs).toContainEqual({ groupId: "group-1", subjectId });
    await expect(
      readJournal(teacherA, { groupId: "group-2", subjectId }),
    ).rejects.toMatchObject({ status: 403 });
    const home = await readTeacherHome(teacherA);
    expect([...home.todayLessons, ...home.upcoming, ...home.unmarked].map((l) => l.id)).toContain(future);
  });

  it("отметка и оценка сохраняются, итоги считаются, повтор — без изменений", async () => {
    const m = student.membership.id;
    await save(teacherA, [
      { type: "ATTENDANCE", entryId: past, membershipId: m, status: "ABSENT", expectedVersion: null },
      { type: "MARK", entryId: past, membershipId: m, slot: 1, mark: 5, gradeId: randomUUID(), expectedVersion: null },
    ]);
    // Повтор того же пакета после обрыва сети не создаёт дублей.
    const again = await save(teacherA, [
      { type: "ATTENDANCE", entryId: past, membershipId: m, status: "ABSENT", expectedVersion: null },
    ]);
    expect(again.saved).toBe(0);
    const j = await readJournal(teacherA, { groupId: "group-1", subjectId });
    expect(j.role).toBe("TEACHER");
    expect(j.attendance.find((x) => x.membershipId === m)?.status).toBe("ABSENT");
    expect(j.grades.find((g) => g.membershipId === m)?.mark).toBe(5);
    const t = j.totals.find((x) => x.membershipId === m)!;
    expect(t.absent).toBe(1);
    expect(t.average).toBe(5);
    // Устаревшая версия — конфликт, ничего не меняется.
    await expect(
      save(teacherA, [
        { type: "ATTENDANCE", entryId: past, membershipId: m, status: "PRESENT", expectedVersion: null },
      ]),
    ).rejects.toMatchObject({ status: 409 });
    const mine = await readMyAttendance(student);
    expect(mine.absent).toBeGreaterThanOrEqual(1);
  });

  it("исправление оценки в день занятия автором — без причины, аннулирование освобождает позицию", async () => {
    const m = student.membership.id;
    const j = await readJournal(teacherA, { groupId: "group-1", subjectId });
    const g = j.grades.find((x) => x.membershipId === m && x.slot === 1)!;
    await save(teacherA, [
      { type: "MARK", entryId: past, membershipId: m, slot: 1, mark: 4, gradeId: randomUUID(), expectedVersion: g.version },
    ]);
    const edited = await db.grade.findUniqueOrThrow({ where: { id: g.id } });
    expect(edited.mark).toBe(4);
    // Деканат исправляет чужую оценку — только с причиной.
    await expect(
      save(staffA, [{ type: "VOID", gradeId: g.id, expectedVersion: edited.version }]),
    ).rejects.toMatchObject({ status: 409 });
    await save(staffA, [
      { type: "VOID", gradeId: g.id, expectedVersion: edited.version, reason: "Ошибка в журнале" },
    ]);
    await save(teacherA, [
      { type: "MARK", entryId: past, membershipId: m, slot: 1, mark: 3, gradeId: randomUUID(), expectedVersion: null },
    ]);
  });

  it("зачёт за занятие требует комментарий; «2» за занятие не становится долгом", async () => {
    const m = student.membership.id;
    await expect(
      save(teacherA, [
        { type: "CREDIT", entryId: past, membershipId: m, credit: "FAILED", comment: " ", gradeId: randomUUID(), expectedVersion: null },
      ]),
    ).rejects.toBeTruthy();
    await save(teacherA, [
      { type: "CREDIT", entryId: past, membershipId: m, credit: "FAILED", comment: "Доклад не сдан", gradeId: randomUUID(), expectedVersion: null },
      { type: "MARK", entryId: past, membershipId: m, slot: 2, mark: 2, gradeId: randomUUID(), expectedVersion: null },
    ]);
    const debts = await readDebts(student);
    const journalIds = (
      await db.grade.findMany({ where: { entryId: past, membershipId: m }, select: { id: true } })
    ).map((g) => g.id);
    expect(debts.open.some((d: { id: string }) => journalIds.includes(d.id))).toBe(false);
  });

  it("будущее закрыто всем; через 7 дней преподаватель не правит, деканат — только с причиной", async () => {
    const m = student.membership.id;
    await expect(
      save(teacherA, [{ type: "ATTENDANCE", entryId: future, membershipId: m, status: "PRESENT", expectedVersion: null }]),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      save(teacherA, [{ type: "ATTENDANCE", entryId: old, membershipId: m, status: "PRESENT", expectedVersion: null }]),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      save(staffA, [{ type: "ATTENDANCE", entryId: old, membershipId: m, status: "PRESENT", expectedVersion: null }]),
    ).rejects.toMatchObject({ status: 409 });
    await save(staffA, [
      { type: "ATTENDANCE", entryId: old, membershipId: m, status: "EXCUSED", expectedVersion: null, reason: "Справка из поликлиники" },
    ]);
  });

  it("студента другой группы отметить нельзя, студент журнал не читает", async () => {
    await expect(
      save(staffA, [
        { type: "ATTENDANCE", entryId: past, membershipId: outsider.membership.id, status: "ABSENT", expectedVersion: null },
      ]),
    ).rejects.toMatchObject({ status: 409 });
    await expect(readJournal(student, { groupId: "group-1", subjectId })).rejects.toMatchObject({
      status: 403,
    });
  });
});
