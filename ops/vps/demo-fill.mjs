import process from "node:process";
import console from "node:console";
import { URL } from "node:url";
import { Buffer } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";
import { hashPassword } from "better-auth/crypto";
import { addDays, dayKey, localInstant, monday } from "../../src/lib/schedule-time.ts";
// Owner-only, separate tools image. Fills the demo university so every screen has
// something to show: neutral names, a demo semester with subjects and teachers
// (only when the groups have no typed lessons for the next two weeks), classmates
// without logins, past attendance and marks, one announcement, deadline and exam,
// and an optional teacher login (password from stdin; empty line — skip).
//   apply --owner-approved   — VPS tools container, verified TLS DB
//   apply --local            — local loopback demo DB from DATABASE_URL
// Re-running is safe: existing rows are kept, nothing is deleted. Seed's simple
// lessons («demo-lesson-*») inside the demo window become DELETED to avoid overlaps.

const UNI = "demo-university";
const GROUPS = ["group-1", "group-2"];
const NAMES = {
  university: "Университет Кампус",
  faculty: { "faculty-1": "Факультет информационных технологий", "faculty-2": "Экономический факультет" },
  program: { "program-1": "Прикладная информатика", "program-2": "Менеджмент" },
  group: { "group-1": "ИТ-101", "group-2": "МН-101" },
  users: {
    "staff@example.test": ["Ольга Миронова"],
    "student1@example.test": ["Анна Смирнова", "Анна", "Смирнова"],
    "student2@example.test": ["Илья Козлов", "Илья", "Козлов"],
  },
};
const TEACHERS = [
  ["demo-teacher-1", "Орлова Е. В."],
  ["demo-teacher-2", "Ковалёв А. С."],
  ["demo-teacher-3", "Лебедева М. И."],
];
const ROOMS = [
  ["demo-room-101", "Главный корпус", "101"],
  ["demo-room-204", "Главный корпус", "204"],
  ["demo-room-305", "Корпус Б", "305"],
];
// [id, название, преподаватель, аудитория]
const SUBJECTS = {
  "group-1": [
    ["demo-subject-prog", "Программирование", "demo-teacher-1", "demo-room-204"],
    ["demo-subject-db", "Базы данных", "demo-teacher-1", "demo-room-305"],
    ["demo-subject-math", "Дискретная математика", "demo-teacher-2", "demo-room-101"],
  ],
  "group-2": [
    ["demo-subject-micro", "Микроэкономика", "demo-teacher-2", "demo-room-101"],
    ["demo-subject-mkt", "Маркетинг", "demo-teacher-3", "demo-room-305"],
    ["demo-subject-eng", "Деловой английский", "demo-teacher-3", "demo-room-204"],
  ],
};
// Группы занимаются в разное время — у преподавателей и аудиторий нет пересечений.
const SLOTS = {
  "group-1": [["09:00", "10:30"], ["10:45", "12:15"], ["12:45", "14:15"]],
  "group-2": [["14:30", "16:00"], ["16:15", "17:45"]],
};
const CLASSMATES = {
  "group-1": [["Белов", "Артём"], ["Васильева", "Дарья"], ["Григорьев", "Никита"], ["Егорова", "Полина"], ["Захаров", "Максим"], ["Ильина", "Софья"], ["Кузнецов", "Егор"]],
  "group-2": [["Александрова", "Вера"], ["Борисов", "Денис"], ["Волкова", "Алиса"], ["Дмитриев", "Глеб"], ["Жукова", "Ева"], ["Комаров", "Лев"]],
};
const TEACHER_EMAIL = "teacher@example.test";

function connection(value, local) {
  const u = new URL(value);
  if (local) {
    if (!["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) || u.pathname.endsWith("_test"))
      throw Error("Local mode needs the loopback demo DB (not *_test)");
    return value;
  }
  if (
    u.hostname !== "db" ||
    u.pathname !== "/campus" ||
    u.searchParams.get("sslmode") !== "verify-full" ||
    u.searchParams.get("sslrootcert") !== "/run/secrets/db-ca.pem" ||
    [...u.searchParams.keys()].length !== 2
  )
    throw Error("Private verified TLS DB required");
  return value;
}
// Детерминированная «случайность»: повторный запуск даёт те же отметки.
const roll = (key) => parseInt(createHash("sha256").update(key).digest("hex").slice(0, 8), 16) / 0xffffffff;

export async function fillDemo(c, { teacherPassword = "", now = new Date() } = {}) {
  const summary = {};
  const one = async (sql, args) => (await c.query(sql, args)).rows[0];
  const uni = await one(`SELECT id, timezone FROM "University" WHERE id = $1`, [UNI]);
  if (!uni) throw Error("Demo university not found");
  const zone = uni.timezone;
  const staffUser = await one(`SELECT id FROM "User" WHERE email = 'staff@example.test'`);
  if (!staffUser) throw Error("Demo staff account not found");
  await c.query("BEGIN");
  try {
    // 1. Нейтральные названия.
    await c.query(`UPDATE "University" SET name = $1 WHERE id = $2`, [NAMES.university, UNI]);
    for (const [id, name] of Object.entries(NAMES.faculty)) await c.query(`UPDATE "Faculty" SET name = $1 WHERE id = $2`, [name, id]);
    for (const [id, name] of Object.entries(NAMES.program)) await c.query(`UPDATE "Program" SET name = $1 WHERE id = $2`, [name, id]);
    for (const [id, name] of Object.entries(NAMES.group)) await c.query(`UPDATE "StudentGroup" SET name = $1, course = COALESCE(course, 1) WHERE id = $2`, [name, id]);
    for (const [email, [name, first, last]] of Object.entries(NAMES.users)) {
      await c.query(`UPDATE "User" SET name = $1 WHERE email = $2`, [name, email]);
      if (first)
        await c.query(
          `UPDATE "StudentProfile" SET "firstName" = $1, "lastName" = $2 WHERE "membershipId" IN (SELECT m.id FROM "UniversityMembership" m JOIN "User" u ON u.id = m."userId" WHERE u.email = $3)`,
          [first, last, email],
        );
    }
    const pool = ["Соколова Н. А.", "Морозов Д. И.", "Васильева Т. Н.", "Фёдоров К. Р."];
    const taken = new Set((await c.query(`SELECT name FROM "Teacher" WHERE "universityId" = $1`, [UNI])).rows.map((r) => r.name));
    for (const t of (await c.query(`SELECT id, name FROM "Teacher" WHERE "universityId" = $1 AND name LIKE 'Демо%' ORDER BY id`, [UNI])).rows) {
      const name = pool.find((p) => !taken.has(p));
      if (!name) break;
      taken.add(name);
      await c.query(`UPDATE "Teacher" SET name = $1, version = version + 1 WHERE id = $2`, [name, t.id]);
      await c.query(`UPDATE "ScheduleEntry" SET teacher = $1 WHERE teacher = $2`, [name, t.name]);
    }

    // 2. Справочники демо-семестра.
    const thisMonday = monday(dayKey(now, zone));
    const from = addDays(thisMonday, -21),
      to = addDays(thisMonday, 48);
    for (const [id, name] of TEACHERS)
      await c.query(`INSERT INTO "Teacher" (id, "universityId", name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [id, UNI, name]);
    const roomId = {};
    for (const [id, building, number] of ROOMS) {
      await c.query(
        `INSERT INTO "Room" (id, "universityId", building, number, "nameKey") VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [id, UNI, building, number, JSON.stringify([building.toLowerCase(), number.toLowerCase()])],
      );
      roomId[id] = (await one(`SELECT id FROM "Room" WHERE "universityId" = $1 AND "nameKey" = $2`, [UNI, JSON.stringify([building.toLowerCase(), number.toLowerCase()])])).id;
    }
    for (const [groupId, list] of Object.entries(SUBJECTS))
      for (const [id, name, teacherId] of list) {
        await c.query(`INSERT INTO "Subject" (id, "universityId", name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [id, UNI, name]);
        await c.query(`INSERT INTO "TeacherSubject" ("teacherId", "subjectId", "universityId") VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [teacherId, id, UNI]);
        const programId = groupId === "group-1" ? "program-1" : "program-2";
        const assignment = "demo-assignment-" + id.slice(13);
        await c.query(
          `INSERT INTO "TeachingAssignment" (id, "universityId", "programId", "subjectId", kind) VALUES ($1, $2, $3, $4, 'SEMINAR') ON CONFLICT DO NOTHING`,
          [assignment, UNI, programId, id],
        );
        await c.query(
          `INSERT INTO "TeachingAssignmentGroup" ("assignmentId", "universityId", "groupId", "teacherId") VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
          [assignment, UNI, groupId, teacherId],
        );
      }

    // 3. Пары — только если у групп нет своих пар с дисциплинами на ближайшие две недели.
    const own = await one(
      `SELECT count(*)::int n FROM "ScheduleEntry" WHERE "universityId" = $1 AND status = 'SCHEDULED' AND "subjectId" IS NOT NULL AND "semesterId" <> 'demo-fill-semester' AND "startsAt" >= $2 AND "startsAt" < $3`,
      [UNI, localInstant(thisMonday, "00:00", zone), localInstant(addDays(thisMonday, 14), "00:00", zone)],
    );
    summary.lessons = 0;
    if (own.n < 10) {
      await c.query(
        `INSERT INTO "Semester" (id, "universityId", name, "nameKey", start, "end", anchor, exclusions) VALUES ('demo-fill-semester', $1, 'Демо-семестр', 'демо-семестр', $2, $3, $2, '[]') ON CONFLICT DO NOTHING`,
        [UNI, from, to],
      );
      // Простые пары первого seed в окне демо уходят, чтобы не пересекаться с новыми.
      const retired = await c.query(
        `UPDATE "ScheduleEntry" SET status = 'DELETED', version = version + 1 WHERE id LIKE 'demo-lesson-%' AND status = 'SCHEDULED' AND "startsAt" >= $1 AND "startsAt" < $2`,
        [localInstant(from, "00:00", zone), localInstant(addDays(to, 1), "00:00", zone)],
      );
      summary.retiredSimpleLessons = retired.rowCount;
      const teacherName = Object.fromEntries(TEACHERS);
      for (let day = from; day <= to; day = addDays(day, 1)) {
        const weekday = new Date(day + "T12:00:00Z").getUTCDay();
        if (weekday === 0 || weekday === 6) continue;
        for (const groupId of GROUPS)
          for (const [slot, [start, end]] of SLOTS[groupId].entries()) {
            const [subjectId, title, teacherId, room] = SUBJECTS[groupId][(weekday + slot) % 3];
            const startsAt = localInstant(day, start, zone),
              endsAt = localInstant(day, end, zone);
            const busy = await one(
              `SELECT 1 FROM "ScheduleEntry" e WHERE e.status = 'SCHEDULED' AND e."startsAt" < $2 AND e."endsAt" > $1 AND (e."groupId" = $3 OR e."teacherId" = $4 OR e."roomId" = $5 OR EXISTS (SELECT 1 FROM "ScheduleGroup" g WHERE g."entryId" = e.id AND g."groupId" = $3 AND g.active)) LIMIT 1`,
              [startsAt, endsAt, groupId, teacherId, roomId[room]],
            );
            if (busy) continue;
            const r = await c.query(
              `INSERT INTO "ScheduleEntry" (id, "universityId", "semesterId", "groupId", "subjectId", "teacherId", "roomId", "slotDay", manual, title, teacher, room, "startsAt", "endsAt", "updatedAt")
               VALUES ($1, $2, 'demo-fill-semester', $3, $4, $5, $6, $7, true, $8, $9, $10, $11, $12, now()) ON CONFLICT DO NOTHING`,
              [`demo-fill-${groupId}-${day}-${slot}`, UNI, groupId, subjectId, teacherId, roomId[room], day, title, teacherName[teacherId], ROOMS.find((x) => x[0] === room).slice(1).join(", "), startsAt, endsAt],
            );
            summary.lessons += r.rowCount;
          }
      }
    }

    // 4. Однокурсники без входа: журнал выглядит как у настоящей группы.
    summary.classmates = 0;
    for (const [groupId, people] of Object.entries(CLASSMATES))
      for (const [i, [last, first]] of people.entries()) {
        const email = `demo.${groupId}.${i + 1}@example.test`;
        if (await one(`SELECT 1 FROM "User" WHERE email = $1`, [email])) continue;
        const userId = randomUUID(),
          membershipId = randomUUID(),
          requestId = randomUUID();
        await c.query(`INSERT INTO "User" (id, name, email, "emailVerified", "updatedAt") VALUES ($1, $2, $3, false, now())`, [userId, `${first} ${last}`, email]);
        await c.query(`INSERT INTO "UniversityMembership" (id, "userId", "universityId", role, status) VALUES ($1, $2, $3, 'STUDENT', 'APPROVED')`, [membershipId, userId, UNI]);
        await c.query(`INSERT INTO "StudentProfile" (id, "membershipId", "firstName", "lastName") VALUES ($1, $2, $3, $4)`, [randomUUID(), membershipId, first, last]);
        await c.query(
          `INSERT INTO "EnrollmentRequest" (id, "membershipId", "targetGroupId", status, "decidedBy", "decidedAt", "createdAt") VALUES ($1, $2, $3, 'APPROVED', 'demo-fill', $4, $4)`,
          [requestId, membershipId, groupId, localInstant(addDays(from, -7), "09:00", zone)],
        );
        await c.query(
          `INSERT INTO "GroupMembership" (id, "membershipId", "groupId", "sourceId", "startedAt") VALUES ($1, $2, $3, $4, $5)`,
          [randomUUID(), membershipId, groupId, requestId, localInstant(addDays(from, -7), "09:00", zone)],
        );
        summary.classmates++;
      }

    // 5. Аккаунт преподавателя (необязательно) — к преподавателю, у которого больше всего пар.
    let teacherUser = await one(`SELECT u.id, m.id membership FROM "User" u JOIN "UniversityMembership" m ON m."userId" = u.id WHERE u.email = $1`, [TEACHER_EMAIL]);
    if (!teacherUser && teacherPassword) {
      if (teacherPassword.length < 12 || teacherPassword.length > 128) throw Error("Teacher password: 12–128 characters");
      const id = randomUUID(),
        membership = randomUUID();
      await c.query(`INSERT INTO "User" (id, name, email, "emailVerified", "updatedAt") VALUES ($1, 'Елена Орлова', $2, true, now())`, [id, TEACHER_EMAIL]);
      await c.query(
        `INSERT INTO "Account" (id, "accountId", "providerId", "userId", password, "updatedAt") VALUES ($1, $2, 'credential', $2, $3, now())`,
        [randomUUID(), id, await hashPassword(teacherPassword)],
      );
      await c.query(`INSERT INTO "UniversityMembership" (id, "userId", "universityId", role, status) VALUES ($1, $2, $3, 'TEACHER', 'APPROVED')`, [membership, id, UNI]);
      teacherUser = { id, membership };
      summary.teacherAccount = "created";
    }
    if (teacherUser && !(await one(`SELECT 1 FROM "Teacher" WHERE "membershipId" = $1`, [teacherUser.membership]))) {
      const busiest = await one(
        `SELECT t.id, t.name FROM "Teacher" t JOIN "ScheduleEntry" e ON e."teacherId" = t.id AND e.status = 'SCHEDULED' WHERE t."universityId" = $1 AND t."membershipId" IS NULL AND t.active GROUP BY t.id, t.name ORDER BY count(*) DESC, t.id LIMIT 1`,
        [UNI],
      );
      if (busiest) {
        await c.query(`UPDATE "Teacher" SET "membershipId" = $1, version = version + 1 WHERE id = $2`, [teacherUser.membership, busiest.id]);
        // Имя аккаунта — как в справочнике, чтобы профиль и расписание совпадали.
        await c.query(`UPDATE "User" SET name = $1 WHERE id = $2`, [busiest.name, teacherUser.id]);
        summary.teacherLinkedTo = busiest.name;
      }
    }

    // 6. Отметки и оценки за прошедшие пары последних 10 дней — только там, где у студента
    // ещё нет отметки. Демо-студенты «учатся» с начала демо-окна, чтобы у них была история.
    await c.query(
      `UPDATE "GroupMembership" SET "startedAt" = $1 WHERE "endedAt" IS NULL AND "revokedAt" IS NULL AND "startedAt" > $1
       AND "membershipId" IN (SELECT m.id FROM "UniversityMembership" m JOIN "User" u ON u.id = m."userId" WHERE u.email IN ('student1@example.test', 'student2@example.test') AND m."universityId" = $2)`,
      [localInstant(addDays(from, -7), "09:00", zone), UNI],
    );
    const author = teacherUser?.id ?? staffUser.id;
    const past = (
      await c.query(
        `SELECT e.id, e."startsAt", e."subjectId", e."groupId" FROM "ScheduleEntry" e
         WHERE e."universityId" = $1 AND e.status = 'SCHEDULED' AND e."subjectId" IS NOT NULL AND e."groupId" = ANY($2)
           AND e."startsAt" < $3 AND e."startsAt" >= $4
           AND NOT EXISTS (SELECT 1 FROM "ScheduleGroup" g WHERE g."entryId" = e.id)
         ORDER BY e."startsAt"`,
        [UNI, GROUPS, new Date(now.getTime() - 2 * 3_600_000), new Date(now.getTime() - 10 * 86_400_000)],
      )
    ).rows;
    summary.attendance = 0;
    summary.marks = 0;
    for (const l of past) {
      const students = (
        await c.query(
          `SELECT gm."membershipId" FROM "GroupMembership" gm JOIN "UniversityMembership" m ON m.id = gm."membershipId" JOIN "User" u ON u.id = m."userId"
           WHERE gm."groupId" = $1 AND gm."endedAt" IS NULL AND gm."revokedAt" IS NULL AND gm."startedAt" <= $2 AND m.status = 'APPROVED' AND m.role = 'STUDENT' AND u.active`,
          [l.groupId, l.startsAt],
        )
      ).rows;
      for (const s of students) {
        const r = roll(l.id + s.membershipId);
        const status = r < 0.08 ? "ABSENT" : r < 0.11 ? "LATE" : r < 0.13 ? "EXCUSED" : "PRESENT";
        const added = await c.query(
          `INSERT INTO "Attendance" (id, "universityId", "entryId", "membershipId", status, "authorId", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6, now()) ON CONFLICT DO NOTHING`,
          [randomUUID(), UNI, l.id, s.membershipId, status, author],
        );
        if (!added.rowCount) continue;
        summary.attendance++;
        if (status !== "ABSENT" && roll("mark" + l.id + s.membershipId) < 0.3) {
          const m = roll("value" + l.id + s.membershipId);
          await c.query(
            `INSERT INTO "Grade" (id, "universityId", "membershipId", "subjectId", kind, mark, "issuedOn", "authorId", "entryId", "entrySlot", "updatedAt")
             VALUES ($1, $2, $3, $4, 'MARK', $5, $6, $7, $8, 1, now()) ON CONFLICT DO NOTHING`,
            [randomUUID(), UNI, s.membershipId, l.subjectId, m < 0.15 ? 3 : m < 0.55 ? 4 : 5, dayKey(l.startsAt, zone), author, l.id],
          );
          summary.marks++;
        }
      }
    }

    // 7. Объявление, дедлайн и экзамен — если нет действующих.
    if (!(await one(`SELECT 1 FROM "Announcement" WHERE "universityId" = $1 AND ("expiresAt" IS NULL OR "expiresAt" > now())`, [UNI]))) {
      await c.query(
        `INSERT INTO "Announcement" (id, "universityId", scope, "groupId", title, body, "authorId", "expiresAt") VALUES ($1, $2, 'GROUP', 'group-1', $3, $4, $5, $6)`,
        [randomUUID(), UNI, "Консультация перед контрольной", "В четверг после второй пары — консультация по дискретной математике в ауд. 101.", staffUser.id, new Date(now.getTime() + 5 * 86_400_000)],
      );
      summary.announcement = 1;
    }
    if (!(await one(`SELECT 1 FROM "Deadline" WHERE "universityId" = $1 AND "deletedAt" IS NULL AND "dueAt" > now()`, [UNI]))) {
      await c.query(
        `INSERT INTO "Deadline" (id, "universityId", scope, "groupId", title, body, "dueAt", "authorId") VALUES ($1, $2, 'GROUP', 'group-1', $3, $4, $5, $6)`,
        [randomUUID(), UNI, "Лабораторная работа №3", "Загрузить отчёт в формате PDF.", localInstant(addDays(thisMonday, 11), "23:59", zone), staffUser.id],
      );
      summary.deadline = 1;
    }
    // Экзамены: ближайший — в субботу через неделю (главная показывает сессию за 14 дней),
    // второй — через три недели. Каждый создаётся, только если на его дату ничего нет.
    summary.exams = 0;
    for (const [days, subjectId, title, teacherId, room] of [
      [12, "demo-subject-prog", "Программирование", "demo-teacher-1", "demo-room-204"],
      [26, "demo-subject-math", "Дискретная математика", "demo-teacher-2", "demo-room-101"],
    ]) {
      const examDay = addDays(thisMonday, days);
      const startsAt = localInstant(examDay, "10:00", zone);
      if (await one(`SELECT 1 FROM "Exam" WHERE "universityId" = $1 AND status = 'SCHEDULED' AND "startsAt"::date = $2::date`, [UNI, startsAt])) continue;
      const examId = randomUUID();
      await c.query(
        `INSERT INTO "Exam" (id, "universityId", "subjectId", kind, title, "startsAt", "endsAt", "teacherId", "teacherName", "roomId", "roomName", "authorId")
         VALUES ($1, $2, $3, 'EXAM', $4, $5, $6, $7, $8, $9, $10, $11)`,
        [examId, UNI, subjectId, title, startsAt, localInstant(examDay, "13:00", zone), teacherId, Object.fromEntries(TEACHERS)[teacherId], roomId[room], ROOMS.find((x) => x[0] === room).slice(1).join(", "), staffUser.id],
      );
      await c.query(`INSERT INTO "ExamGroup" ("examId", "universityId", "groupId") VALUES ($1, $2, 'group-1')`, [examId, UNI]);
      summary.exams++;
    }
    await c.query(
      `INSERT INTO "AuditLog" (id, "actorId", "universityId", "targetId", action, reason) VALUES ($1, 'demo-fill', $2, $2, 'DEMO_FILLED', $3)`,
      [randomUUID(), UNI, JSON.stringify(summary)],
    );
    await c.query("COMMIT");
    return summary;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  }
}

async function readStdinLine() {
  if (process.stdin.isTTY) return "";
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8").split(/\r?\n/)[0] ?? "";
}

if (process.argv[1]?.endsWith("demo-fill.mjs")) {
  let client;
  try {
    const [action, mode] = process.argv.slice(2);
    if (action !== "apply" || !["--owner-approved", "--local"].includes(mode))
      throw Error("Usage: demo-fill.mjs apply --owner-approved|--local  (teacher password on stdin, optional)");
    const local = mode === "--local";
    if (!local) process.loadEnvFile("/run/secrets/migration.env");
    const teacherPassword = (await readStdinLine()).trim();
    client = new pg.Client({ connectionString: connection(process.env.DATABASE_URL, local), connectionTimeoutMillis: 10000 });
    await client.connect();
    if (!local && !client.connection.stream.authorized) throw Error("TLS not authorized");
    const s = await fillDemo(client, { teacherPassword });
    console.log("PASS demo filled:", JSON.stringify(s));
  } catch (e) {
    console.error("STOP:", e instanceof Error ? e.message.split("\n")[0] : "failed");
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => {});
  }
}
