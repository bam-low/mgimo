import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "./db";
import { makeAuth } from "./auth";
import { Denied } from "./security";
import { ORG_KINDS } from "@/lib/terms";
import { emailAddress, personName } from "@/lib/student-import";
import { TIMEZONES } from "./organization";

function deny(status: number, message: string): never {
  const e = new Denied(status);
  e.message = message;
  throw e;
}

/**
 * Мастер первого запуска доступен, только пока в базе нет ни одной организации
 * и администратор сервера задал SETUP_TOKEN. Без ключа первым сотрудником мог бы
 * стать любой, кто открыл сайт раньше владельца.
 */
export async function setupState() {
  const configured = (process.env.SETUP_TOKEN ?? "").length >= 16;
  const empty = (await db.university.count()) === 0;
  return { open: configured && empty, configured, empty };
}

function tokenMatches(given: string) {
  const expected = process.env.SETUP_TOKEN ?? "";
  if (expected.length < 16) return false;
  const a = createHash("sha256").update(given, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

export const setupInput = z
  .object({
    setupToken: z.string().min(1).max(200),
    organization: z.string().trim().min(2).max(120),
    kind: z.enum(ORG_KINDS),
    timezone: z.enum(TIMEZONES),
    lastName: personName,
    firstName: personName,
    email: emailAddress,
    password: z.string().min(12).max(128),
    consent: z.literal(true),
  })
  .strict();

export async function runSetup(input: unknown, headers: Headers) {
  const d = setupInput.parse(input);
  if (!tokenMatches(d.setupToken)) deny(403, "Неверный ключ установки.");
  return db.$transaction(
    async (tx) => {
      // Один мастер за раз: параллельный запрос дождётся и увидит готовую организацию.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('campus-setup', 29))::text`;
      if (await tx.university.count()) deny(409, "Организация уже создана. Войдите в систему.");
      const universityId = "org-" + randomUUID();
      await tx.university.create({
        data: { id: universityId, name: d.organization, timezone: d.timezone, kind: d.kind },
      });
      const response = await makeAuth(tx, true).api.signUpEmail({
        headers,
        body: { name: `${d.firstName} ${d.lastName}`, email: d.email, password: d.password },
        asResponse: true,
      });
      if (!response.ok) deny(400, "Не удалось создать аккаунт. Проверьте данные.");
      const user = await tx.user.findUnique({ where: { email: d.email } });
      if (!user) deny(400, "Не удалось создать аккаунт.");
      const membership = await tx.universityMembership.create({
        data: {
          userId: user.id,
          universityId,
          role: "STAFF",
          status: "APPROVED",
          consentAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          universityId,
          targetId: membership.id,
          action: "SETUP_COMPLETED",
          reason: JSON.stringify({ kind: d.kind, timezone: d.timezone }),
        },
      });
      return { email: d.email };
    },
    { timeout: 20000 },
  );
}
