import { beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { db } from "../src/server/db";
import { auth } from "../src/server/auth";
import { actor } from "../src/server/security";
import {
  orgView,
  organizationLogo,
  requireModule,
  sniffImage,
  updateOrganization,
} from "../src/server/organization";
import { readSchedule, setOnlineLink } from "../src/server/schedule";
import { runSetup } from "../src/server/setup";

if (!new URL(process.env.DATABASE_URL!).pathname.endsWith("_test"))
  throw Error("Dedicated test DB required");
const origin = process.env.BETTER_AUTH_URL!;
type A = Awaited<ReturnType<typeof actor>>;
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function signIn(email: string, password: string) {
  const login = await auth.api.signInEmail({
    headers: new Headers({ origin }),
    body: { email, password },
    asResponse: true,
  });
  expect(login.status).toBe(200);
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

/** Отдельная организация: тест не меняет общую демо-организацию других тестов. */
async function organization() {
  const universityId = "org-test-" + randomUUID();
  await db.university.create({
    data: { id: universityId, name: "Тестовый колледж", timezone: "Europe/Moscow" },
  });
  const id = randomUUID(),
    email = `${id}@example.test`,
    password = randomUUID() + randomUUID();
  await db.user.create({
    data: {
      id,
      name: "Тест Настроек",
      email,
      accounts: {
        create: {
          id: randomUUID(),
          accountId: id,
          providerId: "credential",
          password: await hashPassword(password),
        },
      },
      memberships: { create: { universityId, role: "STAFF", status: "APPROVED" } },
    },
  });
  return { universityId, staff: await signIn(email, password) };
}

const base = (a: A) => {
  const v = orgView(a.membership.university);
  return {
    version: v.version,
    name: v.name,
    tagline: "",
    kind: "COLLEGE" as const,
    timezone: "Europe/Moscow" as const,
    brandColor: "",
    modules: { ...v.modules },
  };
};

let org: Awaited<ReturnType<typeof organization>>;
beforeAll(async () => {
  org = await organization();
});

describe("настройки организации", () => {
  it("сохраняет вид, цвет, модули и пишет аудит; версия защищает от гонки", async () => {
    const saved = await updateOrganization(org.staff, {
      ...base(org.staff),
      brandColor: "#1F5C99",
      modules: { ...base(org.staff).modules, portfolio: false },
    });
    expect(saved.kind).toBe("COLLEGE");
    expect(saved.terms.office).toBe("Учебная часть");
    expect(saved.palette.brand).toBe("#1f5c99");
    expect(saved.modules.portfolio).toBe(false);
    expect(saved.modules.applications).toBe(true);
    const audit = await db.auditLog.findFirst({
      where: { universityId: org.universityId, action: "ORGANIZATION_SETTINGS" },
    });
    expect(JSON.parse(audit!.reason!).disabled).toEqual(["portfolio"]);
    // Старая версия формы: второй сотрудник не перезапишет молча.
    await expect(updateOrganization(org.staff, base(org.staff))).rejects.toMatchObject({
      status: 409,
    });
  });

  it("отклоняет светлый цвет, чужой часовой пояс и лишние поля", async () => {
    const fresh = await db.university.findUniqueOrThrow({ where: { id: org.universityId } });
    const input = { ...base(org.staff), version: fresh.settingsVersion };
    await expect(updateOrganization(org.staff, { ...input, brandColor: "#ffee00" })).rejects.toThrow();
    await expect(updateOrganization(org.staff, { ...input, timezone: "Mars/Olympus" })).rejects.toThrow();
    await expect(updateOrganization(org.staff, { ...input, admin: true })).rejects.toThrow();
  });

  it("логотип: только PNG, JPEG или WebP по содержимому, не по названию", async () => {
    expect(sniffImage(PNG)).toBe("image/png");
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(sniffImage(svg)).toBeNull();
    const fresh = await db.university.findUniqueOrThrow({ where: { id: org.universityId } });
    await expect(
      updateOrganization(org.staff, {
        ...base(org.staff),
        version: fresh.settingsVersion,
        logo: svg.toString("base64"),
      }),
    ).rejects.toMatchObject({ status: 415 });
    const saved = await updateOrganization(org.staff, {
      ...base(org.staff),
      version: fresh.settingsVersion,
      logo: PNG.toString("base64"),
    });
    expect(saved.logo).toMatch(/^\/api\/org\/logo\?v=\d+$/);
    const logo = await organizationLogo(org.universityId);
    expect(logo?.type).toBe("image/png");
    expect(Buffer.from(logo!.bytes).equals(PNG)).toBe(true);
  });

  it("выключенный модуль закрыт на сервере (404), включённый — открыт", async () => {
    const u = await db.university.update({
      where: { id: org.universityId },
      data: { disabledModules: ["portfolio"] },
    });
    const a = { ...org.staff, membership: { ...org.staff.membership, university: u } } as A;
    expect(() => requireModule(a, "portfolio")).toThrow();
    try {
      requireModule(a, "portfolio");
    } catch (e) {
      expect((e as { status: number }).status).toBe(404);
    }
    expect(() => requireModule(a, "applications")).not.toThrow();
  });
});

describe("онлайн-занятия", () => {
  it("ссылка только https и видна в расписании группы", async () => {
    const staff = await signIn(
      ...(await (async () => {
        const id = randomUUID(),
          email = `${id}@example.test`,
          password = randomUUID() + randomUUID();
        await db.user.create({
          data: {
            id,
            name: "Тест Онлайн",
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
              create: { universityId: "demo-university", role: "STAFF", status: "APPROVED" },
            },
          },
        });
        return [email, password] as const;
      })()),
    );
    const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const lesson = await db.scheduleEntry.create({
      data: {
        universityId: "demo-university",
        groupId: "group-1",
        title: "Онлайн-тест",
        startsAt: new Date(`${day}T20:00:00Z`),
        endsAt: new Date(`${day}T20:30:00Z`),
      },
    });
    const input = { entryId: lesson.id, version: lesson.version, series: false };
    await expect(
      setOnlineLink(staff.user.id, "demo-university", { ...input, url: "http://meet.example.test/x" }),
    ).rejects.toThrow();
    await expect(
      setOnlineLink(staff.user.id, "demo-university", { ...input, url: "javascript:alert(1)" }),
    ).rejects.toThrow();
    await expect(
      setOnlineLink(staff.user.id, "demo-university", {
        ...input,
        url: "https://user:secret@meet.example.test/x",
      }),
    ).rejects.toThrow();
    await setOnlineLink(staff.user.id, "demo-university", {
      ...input,
      url: "https://meet.example.test/room-1",
    });
    const week = await readSchedule(staff, { day, view: "week", groupId: "group-1" });
    const shown = (week as { lessons: { id: string; online?: string | null }[] }).lessons.find(
      (l) => l.id === lesson.id,
    );
    expect(shown?.online).toBe("https://meet.example.test/room-1");
    // Сотрудник другой организации не может поставить ссылку на чужую пару.
    await expect(
      setOnlineLink(org.staff.user.id, org.universityId, { ...input, url: "https://x.example.test" }),
    ).rejects.toMatchObject({ status: 404 });
    // Аудит неизменяем: тестовую пару убираем из расписания так же, как сотрудник.
    await db.scheduleEntry.update({ where: { id: lesson.id }, data: { status: "DELETED" } });
  });
});

describe("мастер первого запуска", () => {
  const input = {
    organization: "Новая школа",
    kind: "CENTER",
    timezone: "Europe/Moscow",
    lastName: "Админова",
    firstName: "Анна",
    email: `${randomUUID()}@example.test`,
    password: "Пароль-" + randomUUID(),
    consent: true,
  };
  it("без ключа или с неверным ключом не создаёт ничего", async () => {
    const before = await db.university.count();
    const saved = process.env.SETUP_TOKEN;
    process.env.SETUP_TOKEN = "";
    await expect(runSetup({ ...input, setupToken: "anything" }, new Headers({ origin }))).rejects.toMatchObject({
      status: 403,
    });
    process.env.SETUP_TOKEN = "correct-setup-token-123";
    await expect(runSetup({ ...input, setupToken: "wrong-token" }, new Headers({ origin }))).rejects.toMatchObject({
      status: 403,
    });
    // Организация уже есть: мастер закрыт и с верным ключом.
    await expect(
      runSetup({ ...input, setupToken: "correct-setup-token-123" }, new Headers({ origin })),
    ).rejects.toMatchObject({ status: 409 });
    process.env.SETUP_TOKEN = saved;
    expect(await db.university.count()).toBe(before);
    expect(await db.user.findUnique({ where: { email: input.email } })).toBeNull();
  });
});
