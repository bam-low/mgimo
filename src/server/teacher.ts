import { db } from "./db";
import { actor, teacherAccess } from "./security";
import { addDays, dayKey, localInstant, timeLabel } from "@/lib/schedule-time";
import { EDIT_WINDOW_DAYS } from "@/lib/journal-rules";

type Actor = Awaited<ReturnType<typeof actor>>;

/**
 * Главная преподавателя: пары на сегодня и неделю вперёд, а также прошедшие
 * пары без единой отметки, которые ещё можно отметить (7 дней).
 */
export async function readTeacherHome(a: Actor) {
  const teacher = teacherAccess(a);
  const universityId = a.membership.universityId;
  const zone = a.membership.university.timezone;
  const today = dayKey(new Date(), zone);
  const lessons = await db.scheduleEntry.findMany({
    where: {
      universityId,
      teacherId: teacher.id,
      status: "SCHEDULED",
      startsAt: {
        gte: localInstant(addDays(today, -EDIT_WINDOW_DAYS), "00:00", zone),
        lt: localInstant(addDays(today, 7), "00:00", zone),
      },
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: 300,
    select: {
      id: true,
      title: true,
      startsAt: true,
      endsAt: true,
      room: true,
      roomRef: { select: { building: true, number: true } },
      subjectId: true,
      subject: { select: { name: true } },
      groupId: true,
      group: { select: { name: true } },
      groups: {
        where: { active: true },
        select: { groupId: true, group: { select: { name: true } } },
      },
      _count: { select: { attendance: true } },
    },
  });
  const now = Date.now();
  const view = lessons.map((l) => {
    const groups = l.groups.length
      ? l.groups.map((g) => ({ id: g.groupId, name: g.group.name }))
      : [{ id: l.groupId, name: l.group.name }];
    return {
      id: l.id,
      day: dayKey(l.startsAt, zone),
      start: timeLabel(l.startsAt, zone),
      end: timeLabel(l.endsAt, zone),
      title: l.subject?.name ?? l.title,
      subjectId: l.subjectId,
      room: l.roomRef ? `${l.roomRef.building}, ${l.roomRef.number}` : l.room,
      groups,
      started: l.startsAt.getTime() <= now,
      startsAtMs: l.startsAt.getTime(),
      endsAtMs: l.endsAt.getTime(),
      marked: l._count.attendance > 0,
    };
  });
  return {
    teacher: { id: teacher.id, name: teacher.name },
    today,
    todayLessons: view.filter((l) => l.day === today),
    upcoming: view.filter((l) => l.day > today),
    unmarked: view
      .filter(
        (l) =>
          l.started &&
          !l.marked &&
          l.subjectId &&
          l.day < today &&
          now - l.startsAtMs <= EDIT_WINDOW_DAYS * 86_400_000,
      )
      .reverse(),
  };
}
