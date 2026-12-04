// Обновление демо-базы: нейтральные названия вместо «Демо-…» и сдвиг учебных дат к сегодняшнему дню.
// Запуск из корня (только отдельная демо-БД): ALLOW_DEMO_SEED=yes DATABASE_URL=… node scripts/demo-refresh.mjs
// Повторный запуск безопасен: названия уже нейтральные, а даты сдвигаются, только если пары остались в прошлом.
// История (аудит, переносы, отмены, уведомления) не меняется.
import process from "node:process";
import console from "node:console";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import { addDays, dayKey, monday } from "../src/lib/schedule-time.ts";

if (process.env.ALLOW_DEMO_SEED !== "yes")
  throw Error("Явно задайте ALLOW_DEMO_SEED=yes для отдельной демонстрационной БД");
const UNI = "demo-university";
const GROUPS = ["group-1", "group-2"];
const NAMES = {
  university: "Университет Кампус",
  faculty: { "faculty-1": "Факультет информационных технологий", "faculty-2": "Экономический факультет" },
  program: { "program-1": "Прикладная информатика", "program-2": "Менеджмент" },
  group: { "group-1": "ИТ-101", "group-2": "МН-101" },
  users: {
    "staff@example.test": "Ольга Миронова",
    "student1@example.test": "Анна Смирнова",
    "student2@example.test": "Илья Козлов",
  },
  profiles: {
    "student1@example.test": ["Анна", "Смирнова"],
    "student2@example.test": ["Илья", "Козлов"],
  },
};
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const shiftDay = (day, days) => (/^\d{4}-\d{2}-\d{2}$/.test(day) && day > "1000-01-01" ? addDays(day, days) : day);

try {
  const result = await db.$transaction(
    async (tx) => {
      const uni = await tx.university.findUnique({ where: { id: UNI } });
      if (!uni) throw Error("Демо-университет не найден");
      await tx.university.update({ where: { id: UNI }, data: { name: NAMES.university } });
      for (const [id, name] of Object.entries(NAMES.faculty))
        await tx.faculty.updateMany({ where: { id, universityId: UNI }, data: { name } });
      for (const [id, name] of Object.entries(NAMES.program))
        await tx.program.updateMany({ where: { id }, data: { name } });
      for (const [id, name] of Object.entries(NAMES.group))
        await tx.studentGroup.updateMany({ where: { id }, data: { name } });
      for (const [email, name] of Object.entries(NAMES.users))
        await tx.user.updateMany({ where: { email }, data: { name } });
      for (const [email, [firstName, lastName]] of Object.entries(NAMES.profiles)) {
        const user = await tx.user.findUnique({ where: { email }, include: { memberships: { include: { profile: true } } } });
        const profile = user?.memberships[0]?.profile;
        if (profile) await tx.studentProfile.update({ where: { id: profile.id }, data: { firstName, lastName } });
      }
      // Преподаватели «Демо …» из справочника и их имена в снимках пар и экзаменов.
      const pool = ["Соколова Н. А.", "Морозов Д. И.", "Васильева Т. Н.", "Фёдоров К. Р.", "Белова И. О.", "Никитин С. В."];
      const demoTeachers = await tx.teacher.findMany({
        where: { universityId: UNI, name: { startsWith: "Демо" } },
        orderBy: { id: "asc" },
      });
      const taken = new Set((await tx.teacher.findMany({ where: { universityId: UNI }, select: { name: true } })).map((t) => t.name));
      for (const t of demoTeachers) {
        const name = pool.find((p) => !taken.has(p));
        if (!name) break;
        taken.add(name);
        await tx.teacher.update({ where: { id: t.id }, data: { name, version: { increment: 1 } } });
        await tx.scheduleEntry.updateMany({ where: { teacher: t.name }, data: { teacher: name } });
        await tx.exam.updateMany({ where: { universityId: UNI, teacherName: t.name }, data: { teacherName: name } });
      }
      // Старые пары первого seed: «Демо-преподаватель N», «Демо 101», «вымышленные» названия.
      await tx.scheduleEntry.updateMany({ where: { groupId: { in: GROUPS }, teacher: "Демо-преподаватель 1" }, data: { teacher: "Соколова Н. А." } });
      await tx.scheduleEntry.updateMany({ where: { groupId: { in: GROUPS }, teacher: "Демо-преподаватель 2" }, data: { teacher: "Морозов Д. И." } });
      await tx.$executeRaw`UPDATE "ScheduleEntry" SET "room" = regexp_replace("room", '^Демо ', 'Ауд. ') WHERE "groupId" = ANY(${GROUPS}) AND "room" LIKE 'Демо %'`;
      for (const [from, to] of [
        ["Теория вымышленных систем", "Теория систем"],
        ["История воображаемых городов", "История городов"],
        ["Мастерская цифрового кампуса", "Проектный практикум"],
      ])
        await tx.scheduleEntry.updateMany({ where: { groupId: { in: GROUPS }, title: from }, data: { title: to } });

      // Сдвиг целыми неделями: если пары остались в прошлом, последняя неделя пар становится текущей.
      const scope = { OR: [{ universityId: UNI }, { groupId: { in: GROUPS } }] };
      const last = await tx.scheduleEntry.findFirst({
        where: { ...scope, status: "SCHEDULED" },
        orderBy: { startsAt: "desc" },
        select: { startsAt: true },
      });
      const zone = uni.timezone;
      const target = monday(dayKey(new Date(), zone));
      const lastWeek = last ? monday(dayKey(last.startsAt, zone)) : target;
      const weeks = Math.max(0, Math.round((Date.parse(target) - Date.parse(lastWeek)) / (7 * 86_400_000)));
      const days = weeks * 7;
      if (days) {
        const interval = `${days} days`;
        // Двухшаговая замена slotDay: уникальность (шаблон, день, поколение) проверяется построчно.
        await tx.$executeRaw`UPDATE "ScheduleEntry" SET "slotDay" = '~' || "slotDay" WHERE "slotDay" IS NOT NULL AND ("universityId" = ${UNI} OR "groupId" = ANY(${GROUPS}))`;
        await tx.$executeRaw`UPDATE "ScheduleEntry" SET
            "startsAt" = "startsAt" + ${interval}::interval,
            "endsAt" = "endsAt" + ${interval}::interval,
            "slotDay" = CASE WHEN "slotDay" IS NULL THEN NULL ELSE to_char(substr("slotDay", 2)::date + ${days}::int, 'YYYY-MM-DD') END
          WHERE "universityId" = ${UNI} OR "groupId" = ANY(${GROUPS})`;
        await tx.$executeRaw`UPDATE "Semester" SET "start" = "start" + ${days}::int, "end" = "end" + ${days}::int, "anchor" = "anchor" + ${days}::int WHERE "universityId" = ${UNI}`;
        const semesters = await tx.semester.findMany({ where: { universityId: UNI }, select: { id: true, exclusions: true } });
        for (const s of semesters)
          if (Array.isArray(s.exclusions) && s.exclusions.length)
            await tx.semester.update({
              where: { id: s.id },
              data: {
                exclusions: s.exclusions.map((x) =>
                  typeof x === "string"
                    ? shiftDay(x, days)
                    : x && typeof x === "object"
                      ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === "string" ? shiftDay(v, days) : v]))
                      : x,
                ),
              },
            });
        const templates = await tx.scheduleTemplate.findMany({ where: { universityId: UNI }, select: { id: true, once: true, segments: true } });
        for (const t of templates)
          await tx.scheduleTemplate.update({
            where: { id: t.id },
            data: {
              once: shiftDay(t.once, days),
              segments: Array.isArray(t.segments)
                ? t.segments.map((seg) => ({
                    ...seg,
                    from: shiftDay(seg.from, days),
                    ...(seg.rule ? { rule: { ...seg.rule, once: shiftDay(seg.rule.once, days) } } : {}),
                  }))
                : t.segments,
            },
          });
        await tx.$executeRaw`UPDATE "Exam" SET "startsAt" = "startsAt" + ${interval}::interval, "endsAt" = "endsAt" + ${interval}::interval, "movedFromStartsAt" = "movedFromStartsAt" + ${interval}::interval WHERE "universityId" = ${UNI}`;
        await tx.$executeRaw`UPDATE "Deadline" SET "dueAt" = "dueAt" + ${interval}::interval WHERE "universityId" = ${UNI} AND "deletedAt" IS NULL`;
        await tx.$executeRaw`UPDATE "Grade" SET "issuedOn" = "issuedOn" + ${days}::int WHERE "universityId" = ${UNI}`;
        await tx.$executeRaw`UPDATE "Announcement" SET "expiresAt" = "expiresAt" + ${interval}::interval WHERE "universityId" = ${UNI} AND "expiresAt" IS NOT NULL`;
      }
      await tx.auditLog.create({
        data: {
          actorId: "demo-refresh",
          universityId: UNI,
          targetId: UNI,
          action: "DEMO_REFRESHED",
          reason: JSON.stringify({ shiftedDays: days }),
        },
      });
      return days;
    },
    { timeout: 120000 },
  );
  console.log(
    result
      ? `Демо обновлено: названия нейтральные, учебные даты сдвинуты на ${result / 7} нед.`
      : "Демо обновлено: названия нейтральные, даты уже актуальны.",
  );
} catch (e) {
  console.error("Не удалось обновить демо-данные:", e instanceof Error ? e.message.split("\n")[0] : "ошибка");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
