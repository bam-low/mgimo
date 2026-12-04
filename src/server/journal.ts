import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "./db";
import { actor, staff, studentAccess, teacherAccess, Denied } from "./security";
import { lockMembership, validGroup } from "./enrollment-guards";
import { addDays, dayKey, localInstant, timeLabel, validDay } from "@/lib/schedule-time";
import {
  ATTENDANCE,
  attendanceMark,
  csvCell,
  journalPermission,
  type AttendanceStatus,
  type JournalRole,
} from "@/lib/journal-rules";
import type { Prisma } from "../generated/prisma/client";

type Actor = Awaited<ReturnType<typeof actor>>;
type Tx = Prisma.TransactionClient | typeof db;

const MAX_STUDENTS = 80;
const MAX_LESSONS = 120;
const MAX_SPAN_DAYS = 200;

function deny(status: number, message: string): never {
  const e = new Denied(status);
  e.message = message;
  throw e;
}
const id = z.string().min(1).max(100);
const day = z.string().refine(validDay);
const reason = z.string().trim().min(1).max(500).optional();

/** Занятия группы: своя пара группы или общая пара, где группа подключена. */
const ofGroup = (groupId: string): Prisma.ScheduleEntryWhereInput => ({
  OR: [
    { groupId, groups: { none: {} } },
    { groups: { some: { groupId, active: true } } },
  ],
});

/**
 * Единственная проверка прав журнала.
 * Деканат — любая группа и дисциплина своего вуза.
 * Преподаватель — группа и дисциплина из его назначений или из его занятий.
 */
export async function journalAccess(
  tx: Tx,
  a: Actor,
  groupId: string,
  subjectId: string,
): Promise<{ role: JournalRole; teacherId: string | null }> {
  const universityId = a.membership.universityId;
  if (a.membership.role === "STAFF") {
    staff(a);
    return { role: "STAFF", teacherId: null };
  }
  const teacher = teacherAccess(a);
  const assigned = await tx.teachingAssignmentGroup.findFirst({
    where: {
      universityId,
      teacherId: teacher.id,
      groupId,
      active: true,
      assignment: { subjectId, active: true },
    },
    select: { groupId: true },
  });
  if (assigned) return { role: "TEACHER", teacherId: teacher.id };
  const lesson = await tx.scheduleEntry.findFirst({
    where: {
      universityId,
      subjectId,
      teacherId: teacher.id,
      status: "SCHEDULED",
      ...ofGroup(groupId),
    },
    select: { id: true },
  });
  if (lesson) return { role: "TEACHER", teacherId: teacher.id };
  throw new Denied();
}

/** Группы и дисциплины, доступные в журнале: деканату — все, преподавателю — свои. */
export async function journalScope(a: Actor) {
  const universityId = a.membership.universityId;
  if (a.membership.role === "STAFF") {
    staff(a);
    const groups = await db.studentGroup.findMany({
      where: { program: { faculty: { universityId } } },
      orderBy: [{ active: "desc" }, { name: "asc" }, { id: "asc" }],
      take: 300,
      select: { id: true, name: true, active: true },
    });
    const subjects = await db.subject.findMany({
      where: { universityId },
      orderBy: [{ active: "desc" }, { name: "asc" }, { id: "asc" }],
      take: 300,
      select: { id: true, name: true },
    });
    return {
      groups: groups.map((g) => ({ id: g.id, name: g.name, active: g.active })),
      subjects,
      pairs: null as null | { groupId: string; subjectId: string }[],
    };
  }
  const teacher = teacherAccess(a);
  const assigned = await db.teachingAssignmentGroup.findMany({
    where: { universityId, teacherId: teacher.id, active: true, assignment: { active: true } },
    select: {
      groupId: true,
      group: { select: { name: true, active: true } },
      assignment: { select: { subjectId: true, subject: { select: { name: true } } } },
    },
    take: 300,
  });
  const lessons = await db.scheduleEntry.findMany({
    where: {
      universityId,
      teacherId: teacher.id,
      status: "SCHEDULED",
      subjectId: { not: null },
      startsAt: { gte: new Date(Date.now() - 180 * 86_400_000) },
    },
    select: {
      groupId: true,
      group: { select: { name: true, active: true } },
      subjectId: true,
      subject: { select: { name: true } },
      groups: {
        where: { active: true },
        select: { groupId: true, group: { select: { name: true, active: true } } },
      },
    },
    take: 2000,
  });
  const groups = new Map<string, { id: string; name: string; active: boolean }>();
  const subjects = new Map<string, { id: string; name: string }>();
  const pairs = new Map<string, { groupId: string; subjectId: string }>();
  const add = (g: { id: string; name: string; active: boolean }, s: { id: string; name: string }) => {
    groups.set(g.id, g);
    subjects.set(s.id, s);
    pairs.set(g.id + "|" + s.id, { groupId: g.id, subjectId: s.id });
  };
  for (const r of assigned)
    add(
      { id: r.groupId, name: r.group.name, active: r.group.active },
      { id: r.assignment.subjectId, name: r.assignment.subject.name },
    );
  for (const l of lessons) {
    if (!l.subjectId || !l.subject) continue;
    const linked = l.groups.length
      ? l.groups.map((g) => ({ id: g.groupId, name: g.group.name, active: g.group.active }))
      : [{ id: l.groupId, name: l.group.name, active: l.group.active }];
    for (const g of linked) add(g, { id: l.subjectId, name: l.subject.name });
  }
  const byName = <T extends { name: string }>(x: T[]) =>
    x.sort((p, q) => p.name.localeCompare(q.name, "ru"));
  return {
    groups: byName([...groups.values()]),
    subjects: byName([...subjects.values()]),
    pairs: [...pairs.values()],
  };
}

/** Период по умолчанию — текущий месяц вуза. */
export function defaultPeriod(zone: string, now = new Date()) {
  const today = dayKey(now, zone);
  const from = today.slice(0, 8) + "01";
  const next = addDays(from, 32).slice(0, 8) + "01";
  return { from, to: addDays(next, -1) };
}

async function periodLessons(
  tx: Tx,
  universityId: string,
  groupId: string,
  subjectId: string,
  from: string,
  to: string,
  zone: string,
) {
  const lessons = await tx.scheduleEntry.findMany({
    where: {
      universityId,
      subjectId,
      status: "SCHEDULED",
      startsAt: {
        gte: localInstant(from, "00:00", zone),
        lt: localInstant(addDays(to, 1), "00:00", zone),
      },
      ...ofGroup(groupId),
    },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: MAX_LESSONS + 1,
    select: { id: true, startsAt: true, endsAt: true, teacherId: true, room: true, version: true },
  });
  if (lessons.length > MAX_LESSONS)
    deny(409, `В периоде больше ${MAX_LESSONS} занятий — сократите период.`);
  return lessons;
}

export async function readJournal(
  a: Actor,
  q: { groupId?: string; subjectId?: string; from?: string; to?: string },
) {
  const universityId = a.membership.universityId;
  const zone = a.membership.university.timezone;
  const groupId = id.parse(q.groupId);
  const subjectId = id.parse(q.subjectId);
  const period = defaultPeriod(zone);
  const from = q.from ? day.parse(q.from) : period.from;
  const to = q.to ? day.parse(q.to) : period.to;
  if (from > to) deny(400, "Начало периода позже конца.");
  if (Date.parse(to) - Date.parse(from) > MAX_SPAN_DAYS * 86_400_000)
    deny(409, "Слишком длинный период — выберите не больше семестра.");
  const access = await journalAccess(db, a, groupId, subjectId);
  const group = await validGroup(db, groupId, universityId, false);
  const subject = await db.subject.findFirst({
    where: { id: subjectId, universityId },
    select: { id: true, name: true },
  });
  if (!subject) throw new Denied(404);
  const lessons = await periodLessons(db, universityId, groupId, subjectId, from, to, zone);
  const start = localInstant(from, "00:00", zone);
  const end = localInstant(addDays(to, 1), "00:00", zone);
  const enrollments = await db.groupMembership.findMany({
    where: {
      groupId,
      startedAt: { lt: end },
      OR: [{ endedAt: null }, { endedAt: { gt: start } }],
      membership: { universityId, role: "STUDENT" },
    },
    select: {
      membershipId: true,
      startedAt: true,
      endedAt: true,
      membership: {
        select: {
          status: true,
          user: { select: { active: true } },
          profile: { select: { firstName: true, lastName: true } },
        },
      },
    },
  });
  const byStudent = new Map<
    string,
    { name: string; ranges: [number, number | null][]; active: boolean }
  >();
  for (const e of enrollments) {
    const s = byStudent.get(e.membershipId) ?? {
      name: e.membership.profile
        ? `${e.membership.profile.lastName} ${e.membership.profile.firstName}`
        : "Студент",
      ranges: [],
      active: false,
    };
    s.ranges.push([e.startedAt.getTime(), e.endedAt?.getTime() ?? null]);
    if (!e.endedAt && e.membership.status === "APPROVED" && e.membership.user.active)
      s.active = true;
    byStudent.set(e.membershipId, s);
  }
  if (byStudent.size > MAX_STUDENTS)
    deny(409, `В группе больше ${MAX_STUDENTS} студентов за период.`);
  const students = [...byStudent.entries()]
    .map(([membershipId, s]) => ({ membershipId, ...s }))
    .sort((p, q) => p.name.localeCompare(q.name, "ru") || p.membershipId.localeCompare(q.membershipId));
  const ids = students.map((s) => s.membershipId);
  const entryIds = lessons.map((l) => l.id);
  const [attendance, grades, other] = await Promise.all([
    db.attendance.findMany({
      where: { universityId, entryId: { in: entryIds }, membershipId: { in: ids } },
      select: { entryId: true, membershipId: true, status: true, version: true },
    }),
    db.grade.findMany({
      where: {
        universityId,
        entryId: { in: entryIds },
        membershipId: { in: ids },
        voided: false,
      },
      select: {
        id: true,
        entryId: true,
        membershipId: true,
        entrySlot: true,
        kind: true,
        mark: true,
        credit: true,
        comment: true,
        version: true,
        authorId: true,
        createdAt: true,
      },
    }),
    db.grade.findMany({
      where: {
        universityId,
        subjectId,
        membershipId: { in: ids },
        entryId: null,
        voided: false,
        issuedOn: { gte: new Date(from), lte: new Date(to) },
      },
      orderBy: [{ issuedOn: "asc" }, { id: "asc" }],
      select: { membershipId: true, kind: true, mark: true, credit: true, issuedOn: true },
    }),
  ]);
  const now = Date.now();
  const inGroupAt = (s: (typeof students)[number], t: number) =>
    s.ranges.some(([b, e]) => b <= t && (e === null || t < e));
  const totals = students.map((s) => {
    const marks = [
      ...grades.filter((g) => g.membershipId === s.membershipId && g.kind === "MARK"),
      ...other.filter((g) => g.membershipId === s.membershipId && g.kind === "MARK"),
    ].map((g) => g.mark!);
    const att = attendance.filter((x) => x.membershipId === s.membershipId);
    const credits = [
      ...grades.filter((g) => g.membershipId === s.membershipId && g.kind === "CREDIT"),
      ...other.filter((g) => g.membershipId === s.membershipId && g.kind === "CREDIT"),
    ];
    return {
      membershipId: s.membershipId,
      average: marks.length ? marks.reduce((p, q) => p + q, 0) / marks.length : null,
      marks: marks.length,
      absent: att.filter((x) => x.status === "ABSENT").length,
      excused: att.filter((x) => x.status === "EXCUSED").length,
      late: att.filter((x) => x.status === "LATE").length,
      passed: credits.filter((c) => c.credit === "PASSED").length,
      failed: credits.filter((c) => c.credit === "FAILED").length,
    };
  });
  return {
    role: access.role,
    zone,
    actorId: a.user.id,
    group: { id: group.id, name: group.name, active: group.active },
    subject,
    period: { from, to },
    today: dayKey(new Date(), zone),
    lessons: lessons.map((l) => {
      const t = l.startsAt.getTime();
      return {
        id: l.id,
        day: dayKey(l.startsAt, zone),
        time: timeLabel(l.startsAt, zone),
        startsAt: l.startsAt.toISOString(),
        room: l.room,
        future: t > now,
        marked: attendance.some((x) => x.entryId === l.id),
        attendance: journalPermission({ role: access.role, kind: "ATTENDANCE", lessonStart: t, now }),
      };
    }),
    students: students.map((s) => ({
      membershipId: s.membershipId,
      name: s.name,
      active: s.active,
      lessons: lessons.filter((l) => inGroupAt(s, l.startsAt.getTime())).map((l) => l.id),
    })),
    attendance: attendance.map((x) => ({ ...x, status: x.status as AttendanceStatus })),
    grades: grades.map((g) => ({
      id: g.id,
      entryId: g.entryId!,
      membershipId: g.membershipId,
      slot: g.entrySlot!,
      mark: g.mark,
      credit: g.credit,
      comment: g.comment,
      version: g.version,
      own: g.authorId === a.user.id,
    })),
    other: other.map((g) => ({
      membershipId: g.membershipId,
      label: g.kind === "MARK" ? String(g.mark) : g.credit === "PASSED" ? "зач" : "незач",
      day: g.issuedOn.toISOString().slice(0, 10),
    })),
    totals,
  };
}

const position = { entryId: id, membershipId: id };
const change = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("ATTENDANCE"),
      ...position,
      status: z.enum(ATTENDANCE),
      expectedVersion: z.number().int().positive().nullable(),
      reason,
    })
    .strict(),
  z
    .object({
      type: z.literal("MARK"),
      ...position,
      slot: z.union([z.literal(1), z.literal(2)]),
      mark: z.number().int().min(2).max(5),
      gradeId: z.uuid(),
      expectedVersion: z.number().int().positive().nullable(),
      reason,
    })
    .strict(),
  z
    .object({
      type: z.literal("CREDIT"),
      ...position,
      credit: z.enum(["PASSED", "FAILED"]),
      comment: z.string().trim().min(1).max(300),
      gradeId: z.uuid(),
      expectedVersion: z.number().int().positive().nullable(),
      reason,
    })
    .strict(),
  z
    .object({
      type: z.literal("VOID"),
      gradeId: id,
      expectedVersion: z.number().int().positive(),
      reason,
    })
    .strict(),
]);
export const journalInput = z
  .object({ groupId: id, subjectId: id, changes: z.array(change).min(1).max(50) })
  .strict();

const conflict: () => never = () =>
  deny(409, "Эти ячейки только что изменил кто-то другой. Журнал обновлён — проверьте и повторите.");

export async function saveJournal(a: Actor, input: unknown) {
  const d = journalInput.parse(input);
  const universityId = a.membership.universityId;
  const zone = a.membership.university.timezone;
  return db.$transaction(
    async (tx) => {
      const access = await journalAccess(tx, a, d.groupId, d.subjectId);
      // Позиция ячейки — не больше одного раза в пакете.
      const keys = new Set<string>();
      for (const c of d.changes) {
        const k =
          c.type === "VOID"
            ? "void:" + c.gradeId
            : `${c.type === "ATTENDANCE" ? "att" : c.type === "CREDIT" ? 3 : c.slot}:${c.entryId}:${c.membershipId}`;
        if (keys.has(k)) deny(400, "Одна ячейка встречается в пакете дважды.");
        keys.add(k);
      }
      const voids = d.changes.filter((c) => c.type === "VOID");
      const voidRows = voids.length
        ? await tx.grade.findMany({
            where: { id: { in: voids.map((c) => c.gradeId) }, universityId },
          })
        : [];
      const members = [
        ...new Set([
          ...d.changes.flatMap((c) => (c.type === "VOID" ? [] : [c.membershipId])),
          ...voidRows.map((g) => g.membershipId),
        ]),
      ].sort();
      for (const m of members) await lockMembership(tx, m, universityId);
      await validGroup(tx, d.groupId, universityId, true);
      const entryIds = [
        ...new Set([
          ...d.changes.flatMap((c) => (c.type === "VOID" ? [] : [c.entryId])),
          ...voidRows.map((g) => g.entryId ?? ""),
        ]),
      ];
      const lessons = await tx.scheduleEntry.findMany({
        where: {
          id: { in: entryIds },
          universityId,
          subjectId: d.subjectId,
          status: "SCHEDULED",
          ...ofGroup(d.groupId),
        },
        select: { id: true, startsAt: true },
      });
      const lessonOf = new Map(lessons.map((l) => [l.id, l]));
      const enrollments = await tx.groupMembership.findMany({
        where: {
          groupId: d.groupId,
          membershipId: { in: members },
          endedAt: null,
          revokedAt: null,
          membership: {
            universityId,
            role: "STUDENT",
            status: "APPROVED",
            user: { active: true },
          },
        },
        select: { membershipId: true, startedAt: true },
      });
      const enrolled = new Map(enrollments.map((e) => [e.membershipId, e.startedAt.getTime()]));
      const now = Date.now();
      const check = (
        entryId: string,
        membershipId: string,
        kind: "ATTENDANCE" | "GRADE_NEW" | "GRADE_EDIT",
        why: string | undefined,
        extra: { sameAuthor?: boolean } = {},
      ) => {
        const lesson = lessonOf.get(entryId);
        if (!lesson) deny(404, "Занятие не найдено в журнале этой группы.");
        const since = enrolled.get(membershipId);
        if (since === undefined || since > lesson.startsAt.getTime())
          deny(409, "Студент не был в группе на этом занятии.");
        const p = journalPermission({
          role: access.role,
          kind,
          lessonStart: lesson.startsAt.getTime(),
          now,
          sameDay: dayKey(new Date(now), zone) === dayKey(lesson.startsAt, zone),
          sameAuthor: extra.sameAuthor,
        });
        if (p === "future") deny(409, "Будущие занятия отмечать нельзя.");
        if (p === "closed")
          deny(403, "Прошло больше 7 дней — исправить может только деканат.");
        if (p === "reason" && !why) deny(409, "Для этого исправления нужна причина.");
        return lesson;
      };
      const audit = (targetId: string, action: string, details: Record<string, unknown>) =>
        tx.auditLog.create({
          data: {
            actorId: a.user.id,
            universityId,
            targetId,
            action,
            reason: JSON.stringify({ groupId: d.groupId, subjectId: d.subjectId, ...details }),
          },
        });
      let saved = 0;
      for (const c of d.changes) {
        if (c.type === "ATTENDANCE") {
          const old = await tx.attendance.findUnique({
            where: { entryId_membershipId: { entryId: c.entryId, membershipId: c.membershipId } },
          });
          if ((old?.version ?? null) !== c.expectedVersion) {
            if (old && old.status === c.status) continue; // повтор после обрыва сети
            conflict();
          }
          if (old?.status === c.status) continue;
          check(c.entryId, c.membershipId, "ATTENDANCE", c.reason);
          const row = old
            ? await tx.attendance.update({
                where: { id: old.id },
                data: { status: c.status, authorId: a.user.id, version: { increment: 1 } },
              })
            : await tx.attendance.create({
                data: {
                  id: randomUUID(),
                  universityId,
                  entryId: c.entryId,
                  membershipId: c.membershipId,
                  status: c.status,
                  authorId: a.user.id,
                },
              });
          await audit(row.id, "ATTENDANCE_SET", {
            membershipId: c.membershipId,
            entryId: c.entryId,
            reason: c.reason ?? null,
            before: old ? { status: old.status, version: old.version } : null,
            after: { status: row.status, version: row.version },
          });
          saved++;
          continue;
        }
        if (c.type === "VOID") {
          const old = voidRows.find((g) => g.id === c.gradeId);
          if (!old || !old.entryId) deny(404, "Оценка не найдена.");
          if (old.voided || old.version !== c.expectedVersion) conflict();
          check(old.entryId, old.membershipId, "GRADE_EDIT", c.reason, {
            sameAuthor: old.authorId === a.user.id,
          });
          const row = await tx.grade.update({
            where: { id: old.id },
            data: { voided: true, version: { increment: 1 } },
          });
          await audit(row.id, "GRADE_VOID", {
            membershipId: old.membershipId,
            entryId: old.entryId,
            entrySlot: old.entrySlot,
            reason: c.reason ?? null,
            before: { mark: old.mark, credit: old.credit, comment: old.comment, version: old.version },
            after: { voided: true, version: row.version },
          });
          saved++;
          continue;
        }
        const slot = c.type === "CREDIT" ? 3 : c.slot;
        const old = await tx.grade.findFirst({
          where: {
            universityId,
            entryId: c.entryId,
            membershipId: c.membershipId,
            entrySlot: slot,
            voided: false,
          },
        });
        const same =
          old &&
          (c.type === "MARK"
            ? old.mark === c.mark
            : old.credit === c.credit && old.comment === c.comment);
        if ((old?.version ?? null) !== c.expectedVersion) {
          if (same) continue;
          conflict();
        }
        if (same) continue;
        const lesson = check(
          c.entryId,
          c.membershipId,
          old ? "GRADE_EDIT" : "GRADE_NEW",
          c.reason,
          { sameAuthor: old?.authorId === a.user.id },
        );
        const value =
          c.type === "MARK"
            ? { kind: "MARK", mark: c.mark, credit: null, comment: null }
            : { kind: "CREDIT", mark: null, credit: c.credit, comment: c.comment };
        let row;
        if (old) {
          row = await tx.grade.update({
            where: { id: old.id },
            data: { ...value, version: { increment: 1 } },
          });
        } else {
          if (await tx.grade.findUnique({ where: { id: c.gradeId } })) conflict();
          row = await tx.grade.create({
            data: {
              id: c.gradeId,
              universityId,
              membershipId: c.membershipId,
              subjectId: d.subjectId,
              issuedOn: new Date(dayKey(lesson.startsAt, zone) + "T00:00:00Z"),
              authorId: a.user.id,
              entryId: c.entryId,
              entrySlot: slot,
              ...value,
            },
          });
        }
        await audit(row.id, old ? "GRADE_EDIT" : "GRADE_CREATE", {
          membershipId: c.membershipId,
          entryId: c.entryId,
          entrySlot: slot,
          reason: c.reason ?? null,
          before: old
            ? { mark: old.mark, credit: old.credit, comment: old.comment, version: old.version }
            : null,
          after: { mark: row.mark, credit: row.credit, comment: row.comment, version: row.version },
        });
        saved++;
      }
      return { saved };
    },
    { timeout: 20000 },
  );
}

/** CSV журнала: строки — студенты, столбцы — занятия и итоги. */
export async function exportJournal(
  a: Actor,
  q: { groupId?: string; subjectId?: string; from?: string; to?: string },
) {
  const j = await readJournal(a, q);
  const head = [
    "№",
    "Студент",
    ...j.lessons.map((l) => `${l.day.slice(8, 10)}.${l.day.slice(5, 7)} ${l.time}`),
    "Средний",
    "Н",
    "П",
    "О",
  ];
  const lines = [head.map(csvCell).join(";")];
  j.students.forEach((s, i) => {
    const t = j.totals.find((x) => x.membershipId === s.membershipId)!;
    const cells = j.lessons.map((l) => {
      if (!s.lessons.includes(l.id)) return "—";
      const att = j.attendance.find((x) => x.entryId === l.id && x.membershipId === s.membershipId);
      const gs = j.grades
        .filter((g) => g.entryId === l.id && g.membershipId === s.membershipId)
        .sort((p, q) => p.slot - q.slot)
        .map((g) => (g.slot === 3 ? `${g.credit === "PASSED" ? "зач" : "незач"}: ${g.comment}` : String(g.mark)));
      return [att ? attendanceMark[att.status] : "", ...gs].filter(Boolean).join(" ");
    });
    lines.push(
      [
        i + 1,
        s.name,
        ...cells,
        t.average === null ? "" : t.average.toFixed(2).replace(".", ","),
        t.absent,
        t.excused,
        t.late,
      ]
        .map(csvCell)
        .join(";"),
    );
  });
  return {
    name: `journal-${j.period.from}-${j.period.to}.csv`,
    body: "﻿" + lines.join("\r\n") + "\r\n",
  };
}

/** Посещаемость студента за период: счётчики по дисциплинам и список пропусков. */
export async function readMyAttendance(a: Actor, q: { from?: string; to?: string } = {}) {
  studentAccess(a);
  const zone = a.membership.university.timezone;
  const from = q.from ? day.parse(q.from) : undefined;
  const to = q.to ? day.parse(q.to) : undefined;
  const rows = await db.attendance.findMany({
    where: {
      universityId: a.membership.universityId,
      membershipId: a.membership.id,
      entry: {
        status: "SCHEDULED",
        ...(from || to
          ? {
              startsAt: {
                ...(from ? { gte: localInstant(from, "00:00", zone) } : {}),
                ...(to ? { lt: localInstant(addDays(to, 1), "00:00", zone) } : {}),
              },
            }
          : {}),
      },
    },
    select: {
      status: true,
      entry: { select: { startsAt: true, subject: { select: { id: true, name: true } } } },
    },
    orderBy: { entry: { startsAt: "desc" } },
    take: 2000,
  });
  const subjects = new Map<string, { name: string; absent: number; excused: number; late: number; total: number }>();
  for (const r of rows) {
    const s = r.entry.subject;
    if (!s) continue;
    const t = subjects.get(s.id) ?? { name: s.name, absent: 0, excused: 0, late: 0, total: 0 };
    t.total++;
    if (r.status === "ABSENT") t.absent++;
    if (r.status === "EXCUSED") t.excused++;
    if (r.status === "LATE") t.late++;
    subjects.set(s.id, t);
  }
  return {
    absent: rows.filter((r) => r.status === "ABSENT").length,
    excused: rows.filter((r) => r.status === "EXCUSED").length,
    late: rows.filter((r) => r.status === "LATE").length,
    total: rows.length,
    subjects: [...subjects.entries()]
      .map(([subjectId, s]) => ({ subjectId, ...s }))
      .sort((p, q) => q.absent - p.absent || p.name.localeCompare(q.name, "ru")),
    misses: rows
      .filter((r) => r.status !== "PRESENT")
      .slice(0, 30)
      .map((r) => ({
        day: dayKey(r.entry.startsAt, zone),
        subject: r.entry.subject?.name ?? "Занятие",
        status: r.status as AttendanceStatus,
      })),
  };
}
