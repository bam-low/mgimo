import {
  dayKey,
  monday,
  addDays,
  localInstant,
} from "../src/lib/schedule-time.ts";
import process from "node:process";
import console from "node:console";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword, verifyPassword } from "better-auth/crypto";
if (process.env.ALLOW_DEMO_SEED !== "yes")
  throw Error(
    "Явно задайте ALLOW_DEMO_SEED=yes для отдельной демонстрационной или тестовой БД",
  );
const passwordKeys = [
  "DEMO_STAFF_PASSWORD",
  "DEMO_STUDENT1_PASSWORD",
  "DEMO_STUDENT2_PASSWORD",
];
for (const key of passwordKeys)
  if (
    !process.env[key] ||
    process.env[key].length < 12 ||
    process.env[key].length > 128
  )
    throw Error(
      "Задайте три разных надёжных демонстрационных пароля через окружение",
    );
if (new Set(passwordKeys.map((k) => process.env[k])).size !== 3)
  throw Error(
    "Демонстрационные пароли должны различаться; существующие пароли не изменены",
  );
// Необязательный демо-преподаватель: задайте DEMO_TEACHER_PASSWORD, чтобы показать журнал.
const teacherPassword = process.env.DEMO_TEACHER_PASSWORD;
if (
  teacherPassword !== undefined &&
  teacherPassword !== "" &&
  (teacherPassword.length < 12 ||
    teacherPassword.length > 128 ||
    passwordKeys.some((k) => process.env[k] === teacherPassword))
)
  throw Error(
    "DEMO_TEACHER_PASSWORD: 12–128 символов и не совпадает с другими паролями",
  );
const UNIVERSITY_NAME = "Университет Кампус";
const STRUCTURE = {
  1: {
    faculty: "Факультет информационных технологий",
    program: "Прикладная информатика",
    group: "ИТ-101",
  },
  2: {
    faculty: "Экономический факультет",
    program: "Менеджмент",
    group: "МН-101",
  },
};
const PEOPLE = {
  1: { firstName: "Анна", lastName: "Смирнова" },
  2: { firstName: "Илья", lastName: "Козлов" },
};
const fixtures = [
  ["staff@example.test", "Ольга Миронова", "STAFF", 0, "DEMO_STAFF_PASSWORD"],
  [
    "student1@example.test",
    "Анна Смирнова",
    "STUDENT",
    1,
    "DEMO_STUDENT1_PASSWORD",
  ],
  [
    "student2@example.test",
    "Илья Козлов",
    "STUDENT",
    2,
    "DEMO_STUDENT2_PASSWORD",
  ],
];
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
try {
  // A repeat verifies readiness, never repairs/reopens accounts or resets hashes.
  for (const [email, name, role, n, key] of fixtures) {
    const user = await db.user.findUnique({
      where: { email },
      include: {
        accounts: true,
        memberships: {
          include: {
            profile: true,
            university: true,
            enrollments: {
              where: { endedAt: null, revokedAt: null },
              include: { group: true },
            },
          },
        },
      },
    });
    if (!user) continue;
    const membership = user.memberships.find(
      (m) => m.universityId === "demo-university",
    );
    const account = user.accounts.find((a) => a.providerId === "credential");
    if (
      !user.active ||
      user.name !== name ||
      user.memberships.length !== 1 ||
      !membership?.university.active ||
      membership.role !== role ||
      membership.status !== "APPROVED" ||
      !account?.password ||
      !(await verifyPassword({
        hash: account.password,
        password: process.env[key],
      })) ||
      (n &&
        (membership.profile?.firstName !== PEOPLE[n].firstName ||
          membership.profile?.lastName !== PEOPLE[n].lastName ||
          membership.enrollments.length !== 1 ||
          membership.enrollments[0].groupId !== "group-" + n ||
          !membership.enrollments[0].group.active))
    )
      throw Error(
        "Демонстрационные записи или реквизиты не соответствуют конфигурации. Пароли и права не сбрасывались. Используйте исходные приватные реквизиты либо отдельно разрешённую чистую демо-БД.",
      );
  }
  await db.university.upsert({
    where: { id: "demo-university" },
    create: {
      id: "demo-university",
      name: UNIVERSITY_NAME,
      timezone: "Europe/Moscow",
    },
    update: {},
  });
  for (let n = 1; n <= 2; n++) {
    await db.faculty.upsert({
      where: { id: "faculty-" + n },
      create: {
        id: "faculty-" + n,
        name: STRUCTURE[n].faculty,
        universityId: "demo-university",
      },
      update: {},
    });
    await db.program.upsert({
      where: { id: "program-" + n },
      create: {
        id: "program-" + n,
        name: STRUCTURE[n].program,
        facultyId: "faculty-" + n,
      },
      update: {},
    });
    await db.studentGroup.upsert({
      where: { id: "group-" + n },
      create: {
        id: "group-" + n,
        name: STRUCTURE[n].group,
        course: 1,
        programId: "program-" + n,
      },
      update: {},
    });
  }
  const prepared = await db.studentGroup.findMany({
    where: { id: { in: ["group-1", "group-2"] } },
    include: {
      program: { include: { faculty: { include: { university: true } } } },
    },
  });
  if (
    prepared.length !== 2 ||
    prepared.some((group) => {
      const n = group.id === "group-1" ? 1 : 2;
      return (
        !group.active ||
        !group.program.active ||
        !group.program.faculty.active ||
        group.name !== STRUCTURE[n].group ||
        group.programId !== "program-" + n ||
        group.program.name !== STRUCTURE[n].program ||
        group.program.facultyId !== "faculty-" + n ||
        group.program.faculty.name !== STRUCTURE[n].faculty ||
        group.program.faculty.universityId !== "demo-university" ||
        !group.program.faculty.university.active ||
        group.program.faculty.university.name !== UNIVERSITY_NAME
      );
    })
  )
    throw Error(
      "Демонстрационная учебная структура не готова; существующие названия и история не перезаписаны",
    );
  for (const [email, name, role, n, key] of fixtures) {
    // Never reset passwords or reopen revoked memberships on a repeated seed.
    if (await db.user.findUnique({ where: { email } })) continue;
    const hash = await hashPassword(process.env[key]);
    await db.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { id: randomUUID(), name, email, emailVerified: true },
      });
      await tx.account.create({
        data: {
          id: randomUUID(),
          userId: u.id,
          accountId: u.id,
          providerId: "credential",
          password: hash,
        },
      });
      const m = await tx.universityMembership.create({
        data: {
          userId: u.id,
          universityId: "demo-university",
          role,
          status: "APPROVED",
          ...(role === "STUDENT"
            ? {
                profile: {
                  create: PEOPLE[n],
                },
              }
            : {}),
        },
      });
      if (n) {
        const r = await tx.enrollmentRequest.create({
          data: {
            membershipId: m.id,
            targetGroupId: "group-" + n,
            status: "APPROVED",
            decidedBy: "demo-seed",
            decidedAt: new Date(),
          },
        });
        await tx.groupMembership.create({
          data: { membershipId: m.id, groupId: "group-" + n, sourceId: r.id },
        });
      }
      await tx.auditLog.create({
        data: {
          actorId: "demo-seed",
          universityId: "demo-university",
          targetId: m.id,
          action: "DEMO_PREPARED",
        },
      });
    });
  }
  // Семестр с дисциплинами, преподавателями и аудиториями. Повторный запуск ничего не
  // перезаписывает; даты стареют — сдвиньте их скриптом scripts/demo-refresh.mjs.
  const zone = "Europe/Moscow";
  const thisMonday = monday(dayKey(new Date(), zone));
  // Только в пустой базе: если семестры уже ведут в конструкторе, демо-пары с ними пересеклись бы.
  const fresh = !(await db.semester.count({
    where: { universityId: "demo-university", id: { not: "demo-semester" } },
  }));
  if (fresh) {
    await db.semester.upsert({
      where: { id: "demo-semester" },
      create: {
        id: "demo-semester",
        universityId: "demo-university",
        name: "Вводный модуль",
        nameKey: "вводный модуль",
        start: new Date(addDays(thisMonday, -14) + "T00:00:00Z"),
        end: new Date(addDays(thisMonday, -1) + "T00:00:00Z"),
        anchor: new Date(addDays(thisMonday, -14) + "T00:00:00Z"),
        exclusions: [],
      },
      update: {},
    });
    const teachers = [
      ["demo-teacher-1", "Орлова Е. В."],
      ["demo-teacher-2", "Ковалёв А. С."],
      ["demo-teacher-3", "Лебедева М. И."],
    ];
    for (const [id, name] of teachers)
      await db.teacher.upsert({
        where: { id },
        create: { id, universityId: "demo-university", name },
        update: {},
      });
    const rooms = [
      ["demo-room-101", "Главный корпус", "101"],
      ["demo-room-204", "Главный корпус", "204"],
      ["demo-room-305", "Корпус Б", "305"],
    ];
    for (const [id, building, number] of rooms)
      await db.room.upsert({
        where: { id },
        create: {
          id,
          universityId: "demo-university",
          building,
          number,
          nameKey: JSON.stringify([
            building.toLowerCase(),
            number.toLowerCase(),
          ]),
        },
        update: {},
      });
    // [предмет, преподаватель, аудитория, программа/группа]
    const subjects = {
      1: [
        [
          "demo-subject-prog",
          "Программирование",
          "demo-teacher-1",
          "demo-room-204",
        ],
        ["demo-subject-db", "Базы данных", "demo-teacher-1", "demo-room-305"],
        [
          "demo-subject-math",
          "Дискретная математика",
          "demo-teacher-2",
          "demo-room-101",
        ],
      ],
      2: [
        [
          "demo-subject-micro",
          "Микроэкономика",
          "demo-teacher-2",
          "demo-room-101",
        ],
        ["demo-subject-mkt", "Маркетинг", "demo-teacher-3", "demo-room-305"],
        [
          "demo-subject-eng",
          "Деловой английский",
          "demo-teacher-3",
          "demo-room-204",
        ],
      ],
    };
    const teacherName = Object.fromEntries(teachers);
    const roomName = Object.fromEntries(
      rooms.map(([id, b, n]) => [id, b + ", " + n]),
    );
    for (const n of [1, 2])
      for (const [id, name, teacherId] of subjects[n]) {
        await db.subject.upsert({
          where: { id },
          create: { id, universityId: "demo-university", name },
          update: {},
        });
        await db.teacherSubject.upsert({
          where: { teacherId_subjectId: { teacherId, subjectId: id } },
          create: { teacherId, subjectId: id, universityId: "demo-university" },
          update: {},
        });
        const assignment = "demo-assignment-" + id.slice(13);
        if (
          !(await db.teachingAssignment.findUnique({
            where: { id: assignment },
          }))
        )
          await db.teachingAssignment.create({
            data: {
              id: assignment,
              universityId: "demo-university",
              programId: "program-" + n,
              subjectId: id,
              kind: "SEMINAR",
            },
          });
        if (
          !(await db.teachingAssignmentGroup.findUnique({
            where: {
              assignmentId_groupId: {
                assignmentId: assignment,
                groupId: "group-" + n,
              },
            },
          }))
        )
          await db.teachingAssignmentGroup.create({
            data: {
              assignmentId: assignment,
              groupId: "group-" + n,
              teacherId,
              universityId: "demo-university",
            },
          });
      }
    // Пары вводного модуля: две прошедшие недели, пн–пт, по две в день. Текущую неделю
    // занимают простые пары ниже — так модуль не пересекается с ними и журнал сразу заполняем.
    let created = 0;
    for (let week = -2; week <= -1; week++)
      for (let weekday = 0; weekday < 5; weekday++)
        for (const n of [1, 2])
          for (let slot = 0; slot < 2; slot++) {
            const id = `demo-class-${n}-${week + 2}-${weekday}-${slot}`;
            if (await db.scheduleEntry.findUnique({ where: { id } })) continue;
            const [subjectId, title, teacherId, roomId] =
              subjects[n][(weekday + slot) % 3];
            const day = addDays(thisMonday, week * 7 + weekday);
            const [from, endTime] = {
              1: [
                ["09:00", "10:30"],
                ["10:45", "12:15"],
              ],
              2: [
                ["12:45", "14:15"],
                ["14:30", "16:00"],
              ],
            }[n][slot];
            await db.scheduleEntry.create({
              data: {
                id,
                universityId: "demo-university",
                semesterId: "demo-semester",
                groupId: "group-" + n,
                subjectId,
                teacherId,
                roomId,
                slotDay: day,
                manual: true,
                title,
                teacher: teacherName[teacherId],
                room: roomName[roomId],
                startsAt: localInstant(day, from, zone),
                endsAt: localInstant(day, endTime, zone),
              },
            });
            created++;
          }
    if (created)
      await db.auditLog.create({
        data: {
          actorId: "demo-seed",
          universityId: "demo-university",
          targetId: "demo-semester",
          action: "LESSONS_DEMO_PREPARED",
          reason: JSON.stringify({ lessons: created }),
        },
      });
  }
  // Простые пары текущей недели (без дисциплины). Повторный запуск не трогает
  // изменённые, отменённые или удалённые пары и не переносит их на новую неделю.
  for (let group = 1; group <= 2; group++)
    for (const offset of [0, 1, 2, 3, 4])
      for (let slot = 0; slot < 3; slot++) {
        const id = `demo-lesson-${group}-${offset}-${slot}`;
        if (await db.scheduleEntry.findUnique({ where: { id } })) continue;
        const hour = 8 + slot * 3 + (group - 1),
          day = addDays(thisMonday, offset);
        await db.$transaction(async (tx) => {
          await tx.scheduleEntry.create({
            data: {
              id,
              groupId: "group-" + group,
              title: (group === 1
                ? [
                    "Теория систем",
                    "Проектный практикум",
                    "Практикум проектирования",
                  ]
                : [
                    "История городов",
                    "Лаборатория коммуникаций",
                    "Семинар исследователей",
                  ])[slot],
              teacher: group === 1 ? "Соколова Н. А." : "Морозов Д. И.",
              room: `Ауд. ${group}0${slot + 1}`,
              startsAt: localInstant(
                day,
                `${hour.toString().padStart(2, "0")}:30`,
                zone,
              ),
              endsAt: localInstant(
                day,
                `${(hour + 1).toString().padStart(2, "0")}:50`,
                zone,
              ),
            },
          });
          await tx.auditLog.create({
            data: {
              actorId: "demo-seed",
              universityId: "demo-university",
              targetId: id,
              action: "LESSON_DEMO_PREPARED",
              newGroupId: "group-" + group,
            },
          });
        });
      }
  // Демо-преподаватель с аккаунтом — только если задан пароль и есть его запись в справочнике.
  if (
    teacherPassword &&
    !(await db.user.findUnique({ where: { email: "teacher@example.test" } }))
  ) {
    const linked = await db.teacher.findUnique({
      where: { id: "demo-teacher-1" },
    });
    if (linked && !linked.membershipId) {
      const hash = await hashPassword(teacherPassword);
      await db.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            id: randomUUID(),
            name: "Елена Орлова",
            email: "teacher@example.test",
            emailVerified: true,
          },
        });
        await tx.account.create({
          data: {
            id: randomUUID(),
            userId: u.id,
            accountId: u.id,
            providerId: "credential",
            password: hash,
          },
        });
        const m = await tx.universityMembership.create({
          data: {
            userId: u.id,
            universityId: "demo-university",
            role: "TEACHER",
            status: "APPROVED",
          },
        });
        await tx.teacher.update({
          where: { id: "demo-teacher-1" },
          data: { membershipId: m.id },
        });
        await tx.auditLog.create({
          data: {
            actorId: "demo-seed",
            universityId: "demo-university",
            targetId: m.id,
            action: "DEMO_PREPARED",
          },
        });
      });
    }
  }
  // Initial applications are immutable fictional examples, never reset on seed.
  for (const [suffix, kind] of [
    ["001", "GENERAL_REQUEST"],
    ["002", "STUDY_CERTIFICATE"],
  ]) {
    const id = `00000000-0000-4000-8000-000000043${suffix}`;
    if (await db.application.findUnique({ where: { id } })) continue;
    const applicant = await db.user.findUniqueOrThrow({
      where: { email: "student1@example.test" },
      include: { memberships: true },
    });
    const membershipId = applicant.memberships[0].id;
    await db.$transaction(async (tx) => {
      await tx.application.create({
        data: {
          id,
          universityId: "demo-university",
          membershipId,
          submittedGroupId: "group-1",
          submittedGroupName:
            STRUCTURE[1].faculty +
            " / " +
            STRUCTURE[1].program +
            " / " +
            STRUCTURE[1].group,
          kind,
          subject:
            kind === "GENERAL_REQUEST"
              ? "Вопрос об учебной практике"
              : "Справка об обучении",
          description:
            kind === "GENERAL_REQUEST"
              ? "Подскажите, когда будет известно место прохождения учебной практики?"
              : "Нужна справка для оформления социальной стипендии.",
          ...(kind === "STUDY_CERTIFICATE"
            ? { purpose: "Отдел социальной защиты" }
            : {}),
        },
      });
      await tx.applicationEvent.create({
        data: {
          id: randomUUID(),
          applicationId: id,
          universityId: "demo-university",
          actorId: applicant.id,
          eventType: "APPLICATION_SUBMITTED",
          toStatus: "SUBMITTED",
          applicationVersion: 1,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: applicant.id,
          universityId: "demo-university",
          targetId: id,
          action: "APPLICATION_SUBMITTED",
          reason: JSON.stringify({
            source: "fictional-demo-seed",
            membershipId,
            kind,
          }),
        },
      });
    });
  }
  console.log("Демонстрационные данные подготовлены; реквизиты не выводились.");
} catch (e) {
  // SEED_DEBUG=1 — последняя строка причины, без данных подключения и паролей.
  if (process.env.SEED_DEBUG === "1" && e instanceof Error)
    console.error(e.message.split(/\r?\n/).filter(Boolean).slice(-1)[0]);
  console.error(
    "Не удалось проверить или подготовить демо-данные; пароли и права не сбрасывались. Проверьте приватную конфигурацию seed и отдельную демо-БД.",
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
