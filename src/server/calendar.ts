import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { actor, Denied, studentAccess, teacherAccess } from "./security";
import { moduleOn } from "@/lib/terms";
import { buildCalendar, type CalendarEvent } from "@/lib/ics";
import { examKindLabel } from "@/lib/session";

type Actor = Awaited<ReturnType<typeof actor>>;
const PAST_DAYS = 14,
  FUTURE_DAYS = 180,
  DAY = 86_400_000;
const hash = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");
export const feedToken = /^[\w-]{43}$/;

function role(a: Actor) {
  if (a.membership.role === "TEACHER") {
    teacherAccess(a);
    return "TEACHER" as const;
  }
  studentAccess(a);
  return "STUDENT" as const;
}

/**
 * Новая ссылка подписки. В базе — только хеш, поэтому старая ссылка перестаёт
 * работать сразу: так же пользователь отзывает ссылку, если она попала к другим.
 */
export async function renewCalendarLink(a: Actor) {
  role(a);
  const token = randomBytes(32).toString("base64url");
  await db.calendarFeed.upsert({
    where: { membershipId: a.membership.id },
    create: {
      id: randomBytes(12).toString("hex"),
      universityId: a.membership.universityId,
      membershipId: a.membership.id,
      tokenHash: hash(token),
    },
    update: { tokenHash: hash(token) },
  });
  return { path: `/api/calendar/${token}` };
}

export async function revokeCalendarLink(a: Actor) {
  role(a);
  await db.calendarFeed.deleteMany({ where: { membershipId: a.membership.id } });
  return { ok: true };
}

export async function hasCalendarLink(a: Actor) {
  return (await db.calendarFeed.count({ where: { membershipId: a.membership.id } })) > 0;
}

/** Календарь по секретной ссылке: те же права, что у владельца ссылки сейчас. */
export async function calendarFeed(token: string, now = new Date()) {
  if (!feedToken.test(token)) throw new Denied(404);
  const feed = await db.calendarFeed.findUnique({
    where: { tokenHash: hash(token) },
    include: {
      membership: {
        include: {
          university: true,
          user: { select: { active: true } },
          teacher: true,
          enrollments: {
            where: { endedAt: null, revokedAt: null },
            include: { group: { include: { program: { include: { faculty: true } } } } },
          },
        },
      },
    },
  });
  const m = feed?.membership;
  if (!m || !m.user.active || !m.university.active || m.status !== "APPROVED") throw new Denied(404);
  const from = new Date(now.getTime() - PAST_DAYS * DAY),
    to = new Date(now.getTime() + FUTURE_DAYS * DAY);
  const select = {
    id: true,
    title: true,
    room: true,
    teacher: true,
    startsAt: true,
    endsAt: true,
    status: true,
    version: true,
    onlineUrl: true,
    updatedAt: true,
    template: { select: { onlineUrl: true } },
    group: { select: { name: true } },
  } as const;
  let lessons;
  let groupId: string | null = null;
  if (m.role === "TEACHER") {
    if (!m.teacher?.active) throw new Denied(404);
    lessons = await db.scheduleEntry.findMany({
      where: {
        universityId: m.universityId,
        teacherId: m.teacher.id,
        status: { not: "DELETED" },
        startsAt: { gte: from, lt: to },
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: 2000,
      select,
    });
  } else {
    const e = m.enrollments[0];
    if (
      m.role !== "STUDENT" ||
      m.enrollments.length !== 1 ||
      !e.group.active ||
      !e.group.program.active ||
      !e.group.program.faculty.active ||
      e.group.program.faculty.universityId !== m.universityId
    )
      throw new Denied(404);
    groupId = e.groupId;
    lessons = await db.scheduleEntry.findMany({
      where: {
        OR: [
          { groupId, groups: { none: {} } },
          { groups: { some: { groupId, active: true } } },
        ],
        status: { not: "DELETED" },
        startsAt: { gte: from, lt: to },
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: 2000,
      select,
    });
  }
  const events: CalendarEvent[] = lessons.map((l) => {
    const online = l.onlineUrl ?? l.template?.onlineUrl ?? null;
    return {
      uid: `lesson-${l.id}@campus`,
      title: m.role === "TEACHER" ? `${l.title} · ${l.group.name}` : l.title,
      startsAt: l.startsAt,
      endsAt: l.endsAt,
      location: l.room ? `Аудитория ${l.room}` : online ? "Онлайн" : null,
      description: [l.teacher && m.role !== "TEACHER" ? `Преподаватель: ${l.teacher}` : null, online]
        .filter(Boolean)
        .join("\n"),
      url: online,
      cancelled: l.status === "CANCELLED",
      sequence: l.version,
      updatedAt: l.updatedAt,
    };
  });
  if (groupId && moduleOn(m.university.disabledModules, "session")) {
    const exams = await db.exam.findMany({
      where: {
        universityId: m.universityId,
        groups: { some: { groupId } },
        startsAt: { gte: from, lt: to },
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: 200,
    });
    for (const x of exams)
      events.push({
        uid: `exam-${x.id}@campus`,
        title: `${examKindLabel(x.kind)}: ${x.title}`,
        startsAt: x.startsAt,
        endsAt: x.endsAt,
        location: x.roomName ? `Аудитория ${x.roomName}` : null,
        description: x.teacherName ? `Преподаватель: ${x.teacherName}` : "",
        url: null,
        cancelled: x.status === "CANCELLED",
        sequence: x.version,
        updatedAt: x.createdAt,
      });
  }
  return buildCalendar(m.university.name, m.university.timezone, events, now);
}
