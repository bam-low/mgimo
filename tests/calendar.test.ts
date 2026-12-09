import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { db } from "../src/server/db";
import { auth } from "../src/server/auth";
import { actor } from "../src/server/security";
import { calendarFeed, renewCalendarLink, revokeCalendarLink } from "../src/server/calendar";

if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test"))
  throw Error("Dedicated test DB required");
const origin = process.env.BETTER_AUTH_URL!,
  uni = "demo-university",
  DAY = 86_400_000;
const tokenOf = (path: string) => path.split("/").pop()!;

async function person(role: "STAFF" | "STUDENT", groupId = "group-1") {
  const id = randomUUID(),
    email = `${id}@example.test`,
    password = randomUUID() + randomUUID();
  await db.user.create({
    data: {
      id,
      name: "Тест Календаря",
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
                profile: { create: { firstName: "Тест", lastName: "Календарь" } },
                enrollments: {
                  create: { groupId, sourceId: "fixture-" + randomUUID(), startedAt: new Date(Date.now() - 30 * DAY) },
                },
              }
            : {}),
        },
      },
    },
  });
  const login = await auth.api.signInEmail({
    headers: new Headers({ origin }),
    body: { email, password },
    asResponse: true,
  });
  return actor(
    new Headers({
      origin,
      cookie: login.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; "),
    }),
  );
}

let student: Awaited<ReturnType<typeof actor>>, staff: Awaited<ReturnType<typeof actor>>;
let lessonId: string, otherGroupLesson: string;
beforeAll(async () => {
  student = await person("STUDENT", "group-1");
  staff = await person("STAFF");
  const start = new Date(Date.now() + 2 * DAY);
  start.setUTCHours(21, 10, 0, 0);
  const mk = (groupId: string, title: string) =>
    db.scheduleEntry.create({
      data: {
        universityId: uni,
        groupId,
        title,
        room: "К-1",
        startsAt: start,
        endsAt: new Date(start.getTime() + 30 * 60000),
        onlineUrl: "https://meet.example.test/c1",
      },
    });
  lessonId = (await mk("group-1", "Календарь; своя пара")).id;
  otherGroupLesson = (await mk("group-2", "Чужая пара группы 2")).id;
});

// Пары фикстуры не должны мешать проверкам пересечений в других тестах.
afterAll(async () => {
  await db.scheduleEntry.updateMany({
    where: { id: { in: [lessonId, otherGroupLesson] } },
    data: { status: "DELETED" },
  });
});

describe("подписка на расписание", () => {
  it("ссылка отдаёт пары своей группы, без чужих; в базе только хеш", async () => {
    const { path } = await renewCalendarLink(student);
    expect(path).toMatch(/^\/api\/calendar\/[\w-]{43}$/);
    const token = tokenOf(path);
    const row = await db.calendarFeed.findUniqueOrThrow({ where: { membershipId: student.membership.id } });
    expect(row.tokenHash).not.toContain(token);
    const ics = await calendarFeed(token);
    expect(ics).toContain(`UID:lesson-${lessonId}@campus`);
    expect(ics).toContain("SUMMARY:Календарь\\; своя пара");
    expect(ics).toContain("URL:https://meet.example.test/c1");
    expect(ics).not.toContain(otherGroupLesson);
  });

  it("новая ссылка отключает старую, отключение закрывает доступ", async () => {
    const first = tokenOf((await renewCalendarLink(student)).path);
    const second = tokenOf((await renewCalendarLink(student)).path);
    await expect(calendarFeed(first)).rejects.toMatchObject({ status: 404 });
    await expect(calendarFeed(second)).resolves.toContain("BEGIN:VCALENDAR");
    await revokeCalendarLink(student);
    await expect(calendarFeed(second)).rejects.toMatchObject({ status: 404 });
  });

  it("после отчисления из группы ссылка перестаёт работать", async () => {
    const other = await person("STUDENT", "group-1");
    const token = tokenOf((await renewCalendarLink(other)).path);
    await db.groupMembership.updateMany({
      where: { membershipId: other.membership.id, endedAt: null },
      data: { endedAt: new Date() },
    });
    await expect(calendarFeed(token)).rejects.toMatchObject({ status: 404 });
  });

  it("сотруднику и подделанному токену ссылка не выдаётся", async () => {
    await expect(renewCalendarLink(staff)).rejects.toThrow();
    await expect(calendarFeed("../../etc/passwd")).rejects.toMatchObject({ status: 404 });
    await expect(calendarFeed("A".repeat(43))).rejects.toMatchObject({ status: 404 });
  });
});
