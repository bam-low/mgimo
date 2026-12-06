import { moduleOn } from "@/lib/terms";
import { civilDay } from "@/lib/semester";
import { z } from "zod";
import { db } from "./db";
import { notifyCancellation, notifyMove } from "./notification-events";
import { actor, staff, studentAccess, Denied } from "./security";
import { lockUniversity, requireStaff, validGroup } from "./enrollment-guards";
import {
  localInstant,
  dayKey,
  validDay,
  addDays,
  monday,
} from "@/lib/schedule-time";
const id = z.string().min(1).max(100);
const fields = {
  groupId: id,
  title: z.string().trim().min(1).max(160),
  teacher: z.string().trim().max(120),
  room: z.string().trim().max(80),
  day: z.string().refine(validDay),
  start: z.string().max(5),
  end: z.string().max(5),
};
export const lessonInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("CREATE"), ...fields }).strict(),
  z
    .object({
      action: z.literal("EDIT"),
      id,
      version: z.number().int().positive(),
      ...fields,
    })
    .strict(),
  z
    .object({
      action: z.enum(["CANCEL", "RESTORE", "DELETE"]),
      id,
      version: z.number().int().positive(),
    })
    .strict(),
]);
export async function changeLesson(
  actorId: string,
  universityId: string,
  input: unknown,
) {
  const d = lessonInput.parse(input);
  return db.$transaction(async (tx) => {
    await lockUniversity(tx, universityId);
    await requireStaff(tx, actorId, universityId);
    const current =
      d.action !== "CREATE"
        ? await tx.scheduleEntry.findFirst({
            where: {
              id: d.id,
              group: { program: { faculty: { universityId } } },
            },
          })
        : null;
    if (d.action !== "CREATE" && (!current || current.status === "DELETED"))
      throw new Denied(404);
    if (current?.semesterId) {
      const error = new Denied(409);
      error.message = "Занятие семестра изменяется в конструкторе расписания.";
      throw error;
    }
    if (current && current.version !== (d as { version: number }).version)
      throw new Denied(409);
    const groupId =
      d.action === "CREATE" || d.action === "EDIT"
        ? d.groupId
        : current!.groupId;
    await validGroup(
      tx,
      groupId,
      universityId,
      d.action !== "CANCEL" && d.action !== "DELETE",
    );
    const uni = await tx.university.findUniqueOrThrow({
      where: { id: universityId },
    });
    let startsAt = current?.startsAt,
      endsAt = current?.endsAt;
    if (d.action === "CREATE" || d.action === "EDIT") {
      try {
        startsAt = localInstant(d.day, d.start, uni.timezone);
        endsAt = localInstant(d.day, d.end, uni.timezone);
      } catch {
        throw new Denied(400);
      }
      if (endsAt <= startsAt) throw new Denied(400);
    }
    const status =
      d.action === "CANCEL"
        ? "CANCELLED"
        : d.action === "DELETE"
          ? "DELETED"
          : d.action === "RESTORE" || d.action === "CREATE"
            ? "SCHEDULED"
            : current!.status;
    if (
      (d.action === "CANCEL" && current?.status !== "SCHEDULED") ||
      (d.action === "RESTORE" && current?.status !== "CANCELLED")
    )
      throw new Denied(409);
    if (
      status === "SCHEDULED" &&
      (await tx.scheduleEntry.findFirst({
        where: {
          OR: [
            { groupId, groups: { none: {} } },
            { groups: { some: { groupId, active: true } } },
          ],
          status: "SCHEDULED",
          id: { not: current?.id ?? "" },
          startsAt: { lt: endsAt! },
          endsAt: { gt: startsAt! },
        },
      }))
    )
      throw new Denied(409);
    if (
      status === "SCHEDULED" &&
      (await tx.exam.findFirst({
        where: {
          status: "SCHEDULED",
          groups: { some: { groupId } },
          startsAt: { lt: endsAt! },
          endsAt: { gt: startsAt! },
        },
      }))
    )
      throw new Denied(409);
    const data = {
      universityId,
      groupId,
      startsAt: startsAt!,
      endsAt: endsAt!,
      status,
      ...(d.action === "CREATE" || d.action === "EDIT"
        ? { title: d.title, teacher: d.teacher || null, room: d.room || null }
        : {}),
    };
    const lesson = current
      ? await tx.scheduleEntry.update({
          where: { id: current.id },
          data: { ...data, version: { increment: 1 } },
        })
      : await tx.scheduleEntry.create({
          data: { ...data, title: (d as { title: string }).title },
        });
    await tx.auditLog.create({
      data: {
        actorId,
        universityId,
        targetId: lesson.id,
        action: "LESSON_" + d.action,
        oldGroupId: current?.groupId,
        newGroupId: groupId,
      },
    });
    if (d.action === "CANCEL")
      await notifyCancellation(tx, actorId, universityId, lesson, [groupId]);
    // Перенос в ручном расписании: та же группа, занятие остаётся активным.
    if (
      d.action === "EDIT" &&
      current!.status === "SCHEDULED" &&
      current!.groupId === groupId
    )
      await notifyMove(tx, actorId, universityId, lesson, current!, lesson, [
        groupId,
      ]);
    return { id: lesson.id };
  });
}
export async function readSchedule(
  a: Awaited<ReturnType<typeof actor>>,
  query: { day?: string; view?: string; groupId?: string },
) {
  const zone = a.membership.university.timezone;
  const today = dayKey(new Date(), zone),
    requested = query.day ?? today;
  if (
    !civilDay(requested) ||
    (query.view && !["today", "week"].includes(query.view))
  )
    throw new Denied(400);
  let groupId: string;
  if (a.membership.role === "STAFF") {
    staff(a);
    groupId = query.groupId ?? "group-1";
    await validGroup(db, groupId, a.membership.universityId, false);
  } else {
    groupId = studentAccess(a).groupId;
    if (query.groupId && query.groupId !== groupId) throw new Denied();
  }
  const from = query.view === "week" ? monday(requested) : requested,
    to = addDays(from, query.view === "week" ? 7 : 1);
  const lessons = await db.scheduleEntry.findMany({
    where: {
      OR: [
        { groupId, groups: { none: {} } },
        { groups: { some: { groupId, active: true } } },
      ],
      status: { not: "DELETED" },
      startsAt: {
        gte: localInstant(from, "00:00", zone),
        lt: localInstant(to, "00:00", zone),
      },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: 501,
    select: {
      id: true,
      title: true,
      teacher: true,
      room: true,
      startsAt: true,
      endsAt: true,
      status: true,
      version: true,
      semesterId: true,
      onlineUrl: true,
      template: { select: { onlineUrl: true } },
    },
  });
  if (lessons.length > 500) throw new Denied(413);
  const sessionOn = moduleOn(a.membership.university.disabledModules, "session");
  // Ближайшая пара после показанного периода (до двух недель): что ждёт студента,
  // когда сегодня пары уже закончились или их нет.
  const upcomingQuery =
    a.membership.role === "STAFF" || (query.view ?? "today") !== "today"
      ? Promise.resolve(null)
      : db.scheduleEntry.findFirst({
          where: {
            OR: [
              { groupId, groups: { none: {} } },
              { groups: { some: { groupId, active: true } } },
            ],
            status: "SCHEDULED",
            startsAt: {
              gte: localInstant(to, "00:00", zone),
              lt: localInstant(addDays(to, 14), "00:00", zone),
            },
          },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
          select: { title: true, room: true, startsAt: true, endsAt: true },
        });
  const [group, changes, exams, upcoming] = await Promise.all([
    db.studentGroup.findUniqueOrThrow({
      where: { id: groupId },
      select: { name: true },
    }),
    // Последний перенос каждой пары: «было» для плашки «Перенесено».
    db.scheduleChange.findMany({
      where: { entryId: { in: lessons.map((l) => l.id) } },
      orderBy: [{ entryId: "asc" }, { entryVersion: "desc" }],
      select: {
        entryId: true,
        fromStartsAt: true,
        fromEndsAt: true,
        fromRoom: true,
      },
    }),
    // Экзамены и зачёты сессии своей группы — в общем списке дня студента.
    // В ручном редакторе сотрудника их нет: там правятся только пары.
    a.membership.role === "STAFF" || !sessionOn
      ? Promise.resolve([])
      : db.exam.findMany({
          where: {
            universityId: a.membership.universityId,
            groups: { some: { groupId } },
            startsAt: {
              gte: localInstant(from, "00:00", zone),
              lt: localInstant(to, "00:00", zone),
            },
          },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
          take: 100,
          select: {
            id: true,
            kind: true,
            title: true,
            teacherName: true,
            roomName: true,
            startsAt: true,
            endsAt: true,
            status: true,
            version: true,
            movedFromStartsAt: true,
            movedFromRoom: true,
          },
        }),
    upcomingQuery,
  ]);
  const moved = new Map<string, (typeof changes)[number]>();
  for (const c of changes) if (!moved.has(c.entryId)) moved.set(c.entryId, c);
  const items = [
    ...lessons.map(({ template, onlineUrl, ...l }) => {
      const m = l.status === "SCHEDULED" ? moved.get(l.id) : undefined;
      return {
        ...l,
        online: onlineUrl ?? template?.onlineUrl ?? null,
        startsAt: l.startsAt.toISOString(),
        endsAt: l.endsAt.toISOString(),
        kind: "LESSON" as const,
        moved: m
          ? {
              fromStartsAt: m.fromStartsAt.toISOString(),
              fromEndsAt: m.fromEndsAt.toISOString(),
              fromRoom: m.fromRoom,
            }
          : null,
      };
    }),
    ...exams.map((e) => ({
      id: "exam-" + e.id,
      title: e.title,
      teacher: e.teacherName,
      room: e.roomName,
      startsAt: e.startsAt.toISOString(),
      endsAt: e.endsAt.toISOString(),
      status: e.status,
      version: e.version,
      semesterId: null,
      online: null,
      kind: "EXAM" as const,
      examKind: e.kind,
      moved:
        e.status === "SCHEDULED" && e.movedFromStartsAt
          ? {
              fromStartsAt: e.movedFromStartsAt.toISOString(),
              fromEndsAt: null,
              fromRoom: e.movedFromRoom,
            }
          : null,
    })),
  ].sort(
    (x, y) =>
      Date.parse(x.startsAt) - Date.parse(y.startsAt) ||
      x.id.localeCompare(y.id),
  );
  return {
    groupId,
    groupName: group.name,
    timezone: zone,
    from,
    today,
    view: query.view ?? "today",
    serverNow: new Date().toISOString(),
    lessons: items,
    upcoming: upcoming
      ? {
          title: upcoming.title,
          room: upcoming.room,
          startsAt: upcoming.startsAt.toISOString(),
          endsAt: upcoming.endsAt.toISOString(),
        }
      : null,
  };
}

/** Ссылка на онлайн-занятие: только https, без логинов и паролей в адресе. */
export const onlineUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    if (v === "") return true;
    try {
      const u = new URL(v);
      return u.protocol === "https:" && !!u.hostname && !u.username && !u.password;
    } catch {
      return false;
    }
  }, "Нужна ссылка, начинающаяся с https://");

const onlineInput = z
  .object({
    entryId: id,
    version: z.number().int().positive(),
    url: onlineUrl,
    /** true — для всей серии занятий из конструктора семестра. */
    series: z.boolean(),
  })
  .strict();

export async function setOnlineLink(actorId: string, universityId: string, input: unknown) {
  const d = onlineInput.parse(input);
  return db.$transaction(async (tx) => {
    await requireStaff(tx, actorId, universityId);
    const entry = await tx.scheduleEntry.findFirst({
      where: { id: d.entryId, status: { not: "DELETED" }, group: { program: { faculty: { universityId } } } },
      select: { id: true, version: true, templateId: true },
    });
    if (!entry) throw new Denied(404);
    if (entry.version !== d.version) throw new Denied(409);
    const url = d.url || null;
    if (d.series && entry.templateId) {
      await tx.scheduleTemplate.updateMany({
        where: { id: entry.templateId, universityId },
        data: { onlineUrl: url },
      });
      // Отдельные ссылки пар серии больше не перекрывают общую.
      await tx.scheduleEntry.updateMany({
        where: { templateId: entry.templateId, universityId },
        data: { onlineUrl: null },
      });
    } else {
      await tx.scheduleEntry.update({ where: { id: entry.id }, data: { onlineUrl: url } });
    }
    await tx.auditLog.create({
      data: {
        actorId,
        universityId,
        targetId: d.series && entry.templateId ? entry.templateId : entry.id,
        action: url ? "LESSON_ONLINE_SET" : "LESSON_ONLINE_CLEAR",
      },
    });
    return { ok: true };
  });
}
