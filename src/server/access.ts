import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { hashPassword } from "better-auth/crypto";
import { db } from "./db";
import { makeAuth } from "./auth";
import { actor, staff, Denied } from "./security";
import { lockMembership, requireStaff, validGroup } from "./enrollment-guards";
import { parseCsv } from "./schedule-import";
import {
  emailAddress,
  groupKey,
  personName,
  studentRows,
  MAX_STUDENT_ROWS,
  STUDENT_COLUMNS,
} from "@/lib/student-import";
import type { Prisma } from "../generated/prisma/client";

type Actor = Awaited<ReturnType<typeof actor>>;
type Tx = Prisma.TransactionClient;

export const LINK_KINDS = [
  "GROUP_INVITE",
  "STUDENT_INVITE",
  "TEACHER_INVITE",
  "STAFF_INVITE",
  "PASSWORD_RESET",
] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
const DAY = 24 * 60 * 60 * 1000;
const RESET_LIFETIME = DAY;

function deny(status: number, message: string): never {
  const e = new Denied(status);
  e.message = message;
  throw e;
}
const hashToken = (token: string) =>
  createHash("sha256").update(token, "utf8").digest("hex");
function newToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}
/** Относительный адрес ссылки; полный адрес собирает интерфейс из своего origin. */
export function linkPath(kind: LinkKind, token: string) {
  return kind === "PASSWORD_RESET" ? `/reset/${token}` : `/join/${token}`;
}
const tokenSchema = z.string().regex(/^[\w-]{43}$/);
const id = z.string().min(1).max(100);
const days = z.number().int().min(1).max(30);

export const accessAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("GROUP_INVITE"),
      groupId: id,
      days,
      maxUses: z.number().int().min(1).max(500),
    })
    .strict(),
  z.object({ action: z.literal("STAFF_INVITE"), days }).strict(),
  z.object({ action: z.literal("TEACHER_INVITE"), teacherId: id, days }).strict(),
  z.object({ action: z.literal("PASSWORD_RESET"), membershipId: id }).strict(),
  z.object({ action: z.literal("REVOKE"), linkId: id }).strict(),
  z.object({ action: z.literal("REISSUE"), linkId: id }).strict(),
  z
    .object({
      action: z.literal("RENAME"),
      membershipId: id,
      lastName: personName,
      firstName: personName,
    })
    .strict(),
  z
    .object({
      action: z.literal("IMPORT_PREVIEW"),
      csv: z.string().min(1).max(100_000),
    })
    .strict(),
  z
    .object({
      action: z.literal("IMPORT"),
      csv: z.string().min(1).max(100_000),
      days,
    })
    .strict(),
]);

async function audit(
  tx: Tx,
  actorId: string,
  universityId: string,
  targetId: string,
  action: string,
  details: Record<string, unknown>,
) {
  await tx.auditLog.create({
    data: {
      actorId,
      universityId,
      targetId,
      action,
      reason: JSON.stringify(details),
    },
  });
}

async function insertLink(
  tx: Tx,
  a: Actor,
  data: {
    kind: LinkKind;
    expiresAt: Date;
    maxUses?: number;
    groupId?: string;
    teacherId?: string;
    userId?: string;
    email?: string;
    firstName?: string;
    lastName?: string;
  },
) {
  const { token, tokenHash } = newToken();
  const link = await tx.accessLink.create({
    data: {
      id: randomUUID(),
      universityId: a.membership.universityId,
      createdById: a.user.id,
      tokenHash,
      maxUses: data.maxUses ?? 1,
      ...data,
    },
  });
  await audit(tx, a.user.id, a.membership.universityId, link.id, "ACCESS_LINK_CREATED", {
    kind: link.kind,
    groupId: link.groupId,
    teacherId: link.teacherId,
    userId: link.userId,
    maxUses: link.maxUses,
    expiresAt: link.expiresAt.toISOString(),
  });
  return {
    id: link.id,
    kind: link.kind as LinkKind,
    path: linkPath(link.kind as LinkKind, token),
    expiresAt: link.expiresAt.toISOString(),
  };
}

/** Разбор списка учащихся и сверка групп с учебной структурой вуза. */
async function previewImport(tx: Tx | typeof db, a: Actor, csv: string) {
  const table = parseCsv(csv);
  if (!table.length) deny(400, "Файл пустой.");
  const rows = studentRows(table);
  if (!rows.length) deny(400, "В файле нет строк с учащимися.");
  if (rows.length > MAX_STUDENT_ROWS)
    deny(409, `За один раз — не больше ${MAX_STUDENT_ROWS} учащихся.`);
  const groups = await tx.studentGroup.findMany({
    where: {
      active: true,
      program: {
        active: true,
        faculty: { active: true, universityId: a.membership.universityId },
      },
    },
    select: { id: true, name: true },
  });
  const byName = new Map<string, { id: string; name: string }[]>();
  for (const g of groups) {
    const k = groupKey(g.name);
    byName.set(k, [...(byName.get(k) ?? []), g]);
  }
  const emails = rows.filter((r) => !r.errors.length).map((r) => r.email);
  const taken = new Set(
    (
      await tx.user.findMany({
        where: { email: { in: emails } },
        select: { email: true },
      })
    ).map((u) => u.email.toLowerCase()),
  );
  return rows.map((r) => {
    const errors = [...r.errors];
    const found = r.group ? byName.get(groupKey(r.group)) : undefined;
    if (r.group && !found) errors.push("группа не найдена");
    if (found && found.length > 1) errors.push("несколько групп с таким названием");
    if (taken.has(r.email)) errors.push("аккаунт с этой почтой уже есть");
    return {
      line: r.line,
      lastName: r.lastName,
      firstName: r.firstName,
      email: r.email,
      group: found?.length === 1 ? found[0].name : r.group,
      groupId: found?.length === 1 ? found[0].id : null,
      errors,
    };
  });
}

export function importTemplateCsv() {
  return (
    "﻿" +
    [
      STUDENT_COLUMNS.join(";"),
      "Смирнова;Анна;anna.smirnova@example.test;ИТ-101",
      "Козлов;Илья;ilya.kozlov@example.test;МН-101",
    ].join("\r\n") +
    "\r\n"
  );
}

export async function changeAccess(a: Actor, input: unknown) {
  staff(a);
  const d = accessAction.parse(input);
  const universityId = a.membership.universityId;
  if (d.action === "IMPORT_PREVIEW")
    return { rows: await previewImport(db, a, d.csv) };
  return db.$transaction(
    async (tx) => {
      await requireStaff(tx, a.user.id, universityId);
      const expires = (n: number) => new Date(Date.now() + n * DAY);
      switch (d.action) {
        case "GROUP_INVITE": {
          const group = await validGroup(tx, d.groupId, universityId);
          return insertLink(tx, a, {
            kind: "GROUP_INVITE",
            groupId: group.id,
            maxUses: d.maxUses,
            expiresAt: expires(d.days),
          });
        }
        case "STAFF_INVITE":
          return insertLink(tx, a, {
            kind: "STAFF_INVITE",
            expiresAt: expires(d.days),
          });
        case "TEACHER_INVITE": {
          const teacher = await tx.teacher.findFirst({
            where: { id: d.teacherId, universityId, active: true },
          });
          if (!teacher) deny(404, "Преподаватель не найден или в архиве.");
          if (teacher.membershipId)
            deny(409, "У этого преподавателя уже есть аккаунт.");
          return insertLink(tx, a, {
            kind: "TEACHER_INVITE",
            teacherId: teacher.id,
            expiresAt: expires(d.days),
          });
        }
        case "PASSWORD_RESET": {
          const m = await tx.universityMembership.findFirst({
            where: { id: d.membershipId, universityId, status: "APPROVED" },
            include: { user: true },
          });
          if (!m || !m.user.active) deny(404, "Аккаунт не найден.");
          if (m.userId === a.user.id)
            deny(409, "Свой пароль меняйте через вход и профиль.");
          // Новая ссылка отменяет предыдущие неиспользованные ссылки этого человека.
          await tx.accessLink.updateMany({
            where: {
              universityId,
              kind: "PASSWORD_RESET",
              userId: m.userId,
              revokedAt: null,
              uses: 0,
            },
            data: { revokedAt: new Date() },
          });
          return insertLink(tx, a, {
            kind: "PASSWORD_RESET",
            userId: m.userId,
            expiresAt: new Date(Date.now() + RESET_LIFETIME),
          });
        }
        case "REVOKE":
        case "REISSUE": {
          const link = await tx.accessLink.findFirst({
            where: { id: d.linkId, universityId },
          });
          if (!link) deny(404, "Ссылка не найдена.");
          if (!link.revokedAt)
            await tx.accessLink.update({
              where: { id: link.id },
              data: { revokedAt: new Date() },
            });
          await audit(tx, a.user.id, universityId, link.id, "ACCESS_LINK_REVOKED", {
            kind: link.kind,
          });
          if (d.action === "REVOKE") return { id: link.id };
          if (link.uses >= link.maxUses && link.kind !== "GROUP_INVITE")
            deny(409, "Ссылкой уже воспользовались.");
          if (link.groupId) await validGroup(tx, link.groupId, universityId);
          return insertLink(tx, a, {
            kind: link.kind as LinkKind,
            groupId: link.groupId ?? undefined,
            teacherId: link.teacherId ?? undefined,
            userId: link.userId ?? undefined,
            email: link.email ?? undefined,
            firstName: link.firstName ?? undefined,
            lastName: link.lastName ?? undefined,
            maxUses: link.maxUses,
            expiresAt:
              link.kind === "PASSWORD_RESET"
                ? new Date(Date.now() + RESET_LIFETIME)
                : expires(
                    Math.min(
                      30,
                      Math.max(
                        1,
                        Math.round(
                          (link.expiresAt.getTime() - link.createdAt.getTime()) /
                            DAY,
                        ),
                      ),
                    ),
                  ),
          });
        }
        case "RENAME": {
          await lockMembership(tx, d.membershipId, universityId);
          const m = await tx.universityMembership.findFirst({
            where: { id: d.membershipId, universityId },
            include: { profile: true, user: true },
          });
          if (!m) deny(404, "Аккаунт не найден.");
          const before = m.user.name;
          if (m.profile)
            await tx.studentProfile.update({
              where: { id: m.profile.id },
              data: { firstName: d.firstName, lastName: d.lastName },
            });
          await tx.user.update({
            where: { id: m.userId },
            data: { name: `${d.firstName} ${d.lastName}` },
          });
          await audit(tx, a.user.id, universityId, m.id, "NAME_CHANGED", {
            before,
            after: `${d.firstName} ${d.lastName}`,
          });
          return { id: m.id };
        }
        case "IMPORT": {
          const rows = await previewImport(tx, a, d.csv);
          const bad = rows.filter((r) => r.errors.length);
          if (bad.length)
            deny(
              409,
              `Исправьте строки: ${bad
                .slice(0, 5)
                .map((r) => r.line)
                .join(", ")}${bad.length > 5 ? "…" : ""}. Ничего не создано.`,
            );
          const links = [];
          for (const r of rows) {
            await validGroup(tx, r.groupId!, universityId);
            const link = await insertLink(tx, a, {
              kind: "STUDENT_INVITE",
              groupId: r.groupId!,
              email: r.email,
              firstName: r.firstName,
              lastName: r.lastName,
              expiresAt: expires(d.days),
            });
            links.push({ ...r, path: link.path, expiresAt: link.expiresAt });
          }
          return { links };
        }
      }
    },
    { timeout: 30000 },
  );
}

/** Список действующих ссылок и преподавателей для страницы «Доступ». */
export async function accessOverview(a: Actor) {
  staff(a);
  const universityId = a.membership.universityId;
  const now = new Date();
  const links = await db.accessLink.findMany({
    where: {
      universityId,
      revokedAt: null,
      expiresAt: { gt: now },
      kind: { not: "PASSWORD_RESET" },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 201,
    select: {
      id: true,
      kind: true,
      maxUses: true,
      uses: true,
      expiresAt: true,
      createdAt: true,
      email: true,
      firstName: true,
      lastName: true,
      group: { select: { name: true } },
      teacher: { select: { name: true } },
    },
  });
  const teachers = await db.teacher.findMany({
    where: { universityId },
    orderBy: [{ active: "desc" }, { name: "asc" }, { id: "asc" }],
    take: 300,
    select: {
      id: true,
      name: true,
      active: true,
      membership: {
        select: { id: true, user: { select: { name: true, email: true } } },
      },
    },
  });
  const staffMembers = await db.universityMembership.findMany({
    where: { universityId, role: "STAFF", status: "APPROVED" },
    orderBy: { id: "asc" },
    take: 100,
    select: { id: true, user: { select: { name: true, email: true, active: true } } },
  });
  return {
    links: links
      .filter((l) => l.uses < l.maxUses)
      .slice(0, 200)
      .map((l) => ({
        id: l.id,
        kind: l.kind as LinkKind,
        uses: l.uses,
        maxUses: l.maxUses,
        expiresAt: l.expiresAt.toISOString(),
        createdAt: l.createdAt.toISOString(),
        person:
          l.lastName && l.firstName ? `${l.lastName} ${l.firstName}` : null,
        email: l.email,
        group: l.group?.name ?? null,
        teacher: l.teacher?.name ?? null,
      })),
    teachers: teachers.map((t) => ({
      id: t.id,
      name: t.name,
      active: t.active,
      account: t.membership
        ? {
            membershipId: t.membership.id,
            name: t.membership.user.name,
            email: t.membership.user.email,
          }
        : null,
    })),
    staff: staffMembers
      .filter((m) => m.user.active)
      .map((m) => ({
        membershipId: m.id,
        name: m.user.name,
        email: m.user.email,
        self: m.id === a.membership.id,
      })),
  };
}

/* ---------- Публичная часть: приглашение и сброс пароля ---------- */

async function usableLink(tx: Tx | typeof db, token: string, lock: boolean) {
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success) deny(404, "Ссылка недействительна.");
  const tokenHash = hashToken(parsed.data);
  if (lock && "$queryRaw" in tx)
    await tx.$queryRaw`SELECT "id" FROM "AccessLink" WHERE "tokenHash"=${tokenHash} FOR UPDATE`;
  const link = await tx.accessLink.findUnique({
    where: { tokenHash },
    include: {
      university: true,
      group: {
        include: { program: { include: { faculty: true } } },
      },
      teacher: true,
    },
  });
  if (
    !link ||
    link.revokedAt ||
    link.uses >= link.maxUses ||
    link.expiresAt <= new Date() ||
    !link.university.active
  )
    deny(404, "Ссылка недействительна: срок истёк, ею уже воспользовались или её отозвали. Попросите новую.");
  if (
    link.group &&
    (!link.group.active ||
      !link.group.program.active ||
      !link.group.program.faculty.active ||
      link.group.program.faculty.universityId !== link.universityId)
  )
    deny(404, "Группа из приглашения больше не принимает студентов. Попросите новую ссылку.");
  if (link.teacher && (!link.teacher.active || link.teacher.membershipId))
    deny(404, "Приглашение преподавателя уже использовано или отозвано.");
  return link;
}

/** Что показать на странице приглашения. Не раскрывает ничего, кроме данных самого приглашения. */
export async function inspectLink(token: string, expect: "join" | "reset") {
  const link = await usableLink(db, token, false);
  if ((link.kind === "PASSWORD_RESET") !== (expect === "reset"))
    deny(404, "Ссылка недействительна.");
  return {
    kind: link.kind as LinkKind,
    organization: link.university.name,
    group: link.group?.name ?? null,
    teacher: link.teacher?.name ?? null,
    email: link.email,
    firstName: link.firstName,
    lastName: link.lastName,
    expiresAt: link.expiresAt.toISOString(),
  };
}

export const joinInput = z
  .object({
    token: tokenSchema,
    lastName: personName,
    firstName: personName,
    email: emailAddress,
    password: z.string().min(12).max(128),
    consent: z.literal(true),
  })
  .strict();

export async function acceptInvite(input: unknown, headers: Headers) {
  const d = joinInput.parse(input);
  return db.$transaction(
    async (tx) => {
      const link = await usableLink(tx, d.token, true);
      if (link.kind === "PASSWORD_RESET") deny(404, "Ссылка недействительна.");
      if (link.email && link.email.toLowerCase() !== d.email)
        deny(409, "Приглашение выписано на другую почту.");
      if (await tx.user.findUnique({ where: { email: d.email } }))
        deny(409, "Аккаунт с этой почтой уже есть. Войдите или попросите сбросить пароль.");
      const name = `${d.firstName} ${d.lastName}`;
      const response = await makeAuth(tx, true).api.signUpEmail({
        headers,
        body: { name, email: d.email, password: d.password },
        asResponse: true,
      });
      if (!response.ok) deny(400, "Не удалось создать аккаунт. Проверьте данные.");
      const user = await tx.user.findUnique({ where: { email: d.email } });
      if (!user || (await tx.universityMembership.count({ where: { userId: user.id } })))
        deny(400, "Не удалось создать аккаунт.");
      const universityId = link.universityId;
      const now = new Date();
      const role =
        link.kind === "TEACHER_INVITE"
          ? "TEACHER"
          : link.kind === "STAFF_INVITE"
            ? "STAFF"
            : "STUDENT";
      const membership = await tx.universityMembership.create({
        data: {
          userId: user.id,
          universityId,
          role,
          status: "APPROVED",
          consentAt: now,
          ...(role === "STUDENT"
            ? { profile: { create: { firstName: d.firstName, lastName: d.lastName } } }
            : {}),
        },
      });
      if (role === "STUDENT") {
        const group = await validGroup(tx, link.groupId!, universityId);
        const request = await tx.enrollmentRequest.create({
          data: {
            membershipId: membership.id,
            targetGroupId: group.id,
            status: "APPROVED",
            reason: "Приглашение",
            decidedBy: link.createdById,
            decidedAt: now,
          },
        });
        await tx.groupMembership.create({
          data: {
            membershipId: membership.id,
            groupId: group.id,
            sourceId: request.id,
            startedAt: now,
          },
        });
      }
      if (role === "TEACHER") {
        const linked = await tx.teacher.updateMany({
          where: { id: link.teacherId!, universityId, membershipId: null, active: true },
          data: { membershipId: membership.id, version: { increment: 1 } },
        });
        if (linked.count !== 1) deny(409, "Приглашение преподавателя уже использовано.");
      }
      const used = await tx.accessLink.updateMany({
        where: { id: link.id, uses: link.uses, revokedAt: null },
        data: { uses: { increment: 1 } },
      });
      if (used.count !== 1) deny(409, "Ссылкой только что воспользовались. Обновите страницу.");
      await audit(tx, user.id, universityId, membership.id, "INVITE_ACCEPTED", {
        linkId: link.id,
        kind: link.kind,
        role,
        groupId: link.groupId,
        teacherId: link.teacherId,
      });
      return { email: d.email, role };
    },
    { timeout: 20000 },
  );
}

export const resetInput = z
  .object({ token: tokenSchema, password: z.string().min(12).max(128) })
  .strict();

export async function resetPassword(input: unknown) {
  const d = resetInput.parse(input);
  const hash = await hashPassword(d.password);
  return db.$transaction(async (tx) => {
    const link = await usableLink(tx, d.token, true);
    if (link.kind !== "PASSWORD_RESET" || !link.userId) deny(404, "Ссылка недействительна.");
    const user = await tx.user.findUnique({ where: { id: link.userId } });
    if (!user?.active) deny(404, "Ссылка недействительна.");
    const account = await tx.account.findFirst({
      where: { userId: user.id, providerId: "credential" },
    });
    if (account)
      await tx.account.update({ where: { id: account.id }, data: { password: hash } });
    else
      await tx.account.create({
        data: {
          id: randomUUID(),
          userId: user.id,
          accountId: user.id,
          providerId: "credential",
          password: hash,
        },
      });
    // Все прежние входы завершаются: тот, у кого был старый пароль, выйдет.
    await tx.session.deleteMany({ where: { userId: user.id } });
    const used = await tx.accessLink.updateMany({
      where: { id: link.id, uses: 0, revokedAt: null },
      data: { uses: 1 },
    });
    if (used.count !== 1) deny(409, "Ссылкой уже воспользовались.");
    await audit(tx, user.id, link.universityId, link.id, "PASSWORD_RESET_USED", {});
    return { email: user.email };
  });
}

export const profileInput = z
  .object({ lastName: personName, firstName: personName })
  .strict();

/** Студент или преподаватель исправляет своё ФИО. */
export async function renameSelf(a: Actor, input: unknown) {
  const d = profileInput.parse(input);
  if (a.membership.status !== "APPROVED") throw new Denied();
  return db.$transaction(async (tx) => {
    await lockMembership(tx, a.membership.id, a.membership.universityId);
    const m = await tx.universityMembership.findUniqueOrThrow({
      where: { id: a.membership.id },
      include: { profile: true, user: true },
    });
    if (m.profile)
      await tx.studentProfile.update({
        where: { id: m.profile.id },
        data: { firstName: d.firstName, lastName: d.lastName },
      });
    await tx.user.update({
      where: { id: m.userId },
      data: { name: `${d.firstName} ${d.lastName}` },
    });
    await audit(tx, a.user.id, a.membership.universityId, m.id, "NAME_CHANGED", {
      before: m.user.name,
      after: `${d.firstName} ${d.lastName}`,
    });
    return { id: m.id };
  });
}

/** Студенты группы для смены пароля и ФИО (только действующие прикрепления). */
export async function groupPeople(a: Actor, groupId: string) {
  staff(a);
  const universityId = a.membership.universityId;
  await validGroup(db, id.parse(groupId), universityId, false);
  const rows = await db.universityMembership.findMany({
    where: {
      universityId,
      role: "STUDENT",
      enrollments: { some: { groupId, endedAt: null, revokedAt: null } },
    },
    take: 201,
    select: {
      id: true,
      status: true,
      user: { select: { email: true, active: true } },
      profile: { select: { firstName: true, lastName: true } },
    },
  });
  if (rows.length > 200) deny(409, "В группе больше 200 студентов.");
  return rows
    .map((m) => ({
      membershipId: m.id,
      firstName: m.profile?.firstName ?? "",
      lastName: m.profile?.lastName ?? "",
      email: m.user.email,
      active: m.user.active && m.status === "APPROVED",
    }))
    .sort((p, q) => `${p.lastName} ${p.firstName}`.localeCompare(`${q.lastName} ${q.firstName}`, "ru"));
}
