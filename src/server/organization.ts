import { cache } from "react";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "./db";
import { actor, Denied } from "./security";
import {
  MODULE_KEYS,
  ORG_KINDS,
  brandPalette,
  moduleOn,
  termsFor,
  validBrandColor,
  type ModuleKey,
} from "@/lib/terms";

type Actor = Awaited<ReturnType<typeof actor>>;
type OrgRow = {
  id: string;
  name: string;
  timezone: string;
  kind: string;
  tagline: string | null;
  brandColor: string | null;
  logoType: string | null;
  disabledModules: string[];
  settingsVersion: number;
};

export const LOGO_MAX_BYTES = 200 * 1024;
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const TIMEZONES = [
  "Europe/Kaliningrad",
  "Europe/Moscow",
  "Europe/Samara",
  "Asia/Yekaterinburg",
  "Asia/Omsk",
  "Asia/Novosibirsk",
  "Asia/Krasnoyarsk",
  "Asia/Irkutsk",
  "Asia/Yakutsk",
  "Asia/Vladivostok",
  "Asia/Magadan",
  "Asia/Kamchatka",
  "Asia/Almaty",
  "Asia/Tashkent",
  "Europe/Minsk",
] as const;

const orgSelect = {
  id: true,
  name: true,
  timezone: true,
  kind: true,
  tagline: true,
  brandColor: true,
  logoType: true,
  disabledModules: true,
  settingsVersion: true,
} as const;

export function orgView(u: OrgRow) {
  const terms = termsFor(u.kind);
  return {
    id: u.id,
    name: u.name,
    timezone: u.timezone,
    kind: (ORG_KINDS as readonly string[]).includes(u.kind) ? u.kind : "UNIVERSITY",
    tagline: u.tagline || terms.tagline,
    customTagline: u.tagline ?? "",
    brandColor: u.brandColor ?? "",
    palette: brandPalette(u.brandColor),
    logo: u.logoType ? `/api/org/logo?v=${u.settingsVersion}` : null,
    modules: Object.fromEntries(
      MODULE_KEYS.map((k) => [k, moduleOn(u.disabledModules, k)]),
    ) as Record<ModuleKey, boolean>,
    terms,
    version: u.settingsVersion,
  };
}
export type OrgView = ReturnType<typeof orgView>;

/** Организация для страниц без входа: только если в базе ровно одна активная. */
async function soleOrganization() {
  const rows = await db.university.findMany({
    where: { active: true },
    select: orgSelect,
    take: 2,
  });
  return rows.length === 1 ? orgView(rows[0]) : null;
}

/** Настройки организации текущего запроса; один запрос к базе на страницу. */
export const currentOrg = cache(async (): Promise<OrgView | null> => {
  try {
    const a = await actor(await headers());
    return orgView(a.membership.university);
  } catch {
    try {
      return await soleOrganization();
    } catch {
      return null;
    }
  }
});

export const publicOrg = cache(async () => {
  try {
    return await soleOrganization();
  } catch {
    return null;
  }
});

/** Выключенный модуль недоступен и на сервере, а не только скрыт из меню. */
export function requireModule(a: Actor, key: ModuleKey) {
  if (!moduleOn(a.membership.university.disabledModules, key)) throw new Denied(404);
}

function deny(status: number, message: string): never {
  const e = new Denied(status);
  e.message = message;
  throw e;
}

export function sniffImage(bytes: Uint8Array): (typeof LOGO_TYPES)[number] | null {
  const starts = (sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

const settingsInput = z
  .object({
    version: z.number().int().positive(),
    name: z.string().trim().min(2).max(120),
    tagline: z.string().trim().max(60),
    kind: z.enum(ORG_KINDS),
    timezone: z.enum(TIMEZONES),
    brandColor: z
      .string()
      .trim()
      .refine((v) => v === "" || validBrandColor(v), {
        message: "Цвет слишком светлый: белый текст на нём будет плохо читаться.",
      }),
    modules: z.object(
      Object.fromEntries(MODULE_KEYS.map((k) => [k, z.boolean()])) as Record<
        ModuleKey,
        z.ZodBoolean
      >,
    ).strict(),
    // undefined — оставить, null — удалить, строка — новый логотип (base64).
    logo: z.string().max(Math.ceil((LOGO_MAX_BYTES * 4) / 3) + 4).nullable().optional(),
  })
  .strict();

export async function organizationSettings(a: Actor) {
  return orgView(a.membership.university);
}

export async function updateOrganization(a: Actor, input: unknown) {
  const d = settingsInput.parse(input);
  let logo: { bytes: Uint8Array<ArrayBuffer>; type: string } | null | undefined;
  if (d.logo === null) logo = null;
  else if (typeof d.logo === "string") {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(d.logo)) deny(400, "Файл логотипа повреждён.");
    const bytes = new Uint8Array(Buffer.from(d.logo, "base64"));
    if (!bytes.length || bytes.length > LOGO_MAX_BYTES)
      deny(413, "Логотип должен быть не больше 200 КБ.");
    const type = sniffImage(bytes);
    if (!type) deny(415, "Логотип — PNG, JPEG или WebP.");
    logo = { bytes, type };
  }
  const universityId = a.membership.universityId;
  const disabled = MODULE_KEYS.filter((k) => !d.modules[k]);
  return db.$transaction(async (tx) => {
    const changed = await tx.university.updateMany({
      where: { id: universityId, settingsVersion: d.version, active: true },
      data: {
        name: d.name,
        tagline: d.tagline || null,
        kind: d.kind,
        timezone: d.timezone,
        brandColor: d.brandColor ? d.brandColor.toLowerCase() : null,
        disabledModules: disabled,
        ...(logo === null
          ? { logo: null, logoType: null }
          : logo
            ? { logo: logo.bytes, logoType: logo.type }
            : {}),
        settingsVersion: { increment: 1 },
      },
    });
    if (changed.count !== 1)
      deny(409, "Настройки только что изменил другой сотрудник. Обновите страницу.");
    await tx.auditLog.create({
      data: {
        actorId: a.user.id,
        universityId,
        targetId: universityId,
        action: "ORGANIZATION_SETTINGS",
        reason: JSON.stringify({
          kind: d.kind,
          timezone: d.timezone,
          brandColor: d.brandColor || null,
          disabled,
          logo: logo === undefined ? "kept" : logo === null ? "removed" : "replaced",
        }),
      },
    });
    const row = await tx.university.findUniqueOrThrow({
      where: { id: universityId },
      select: orgSelect,
    });
    return orgView(row);
  });
}

/** Логотип: показывается и на странице входа, поэтому без проверки сессии. */
export async function organizationLogo(universityId?: string) {
  const row = universityId
    ? await db.university.findFirst({
        where: { id: universityId, active: true },
        select: { logo: true, logoType: true },
      })
    : await (async () => {
        const rows = await db.university.findMany({
          where: { active: true },
          select: { logo: true, logoType: true },
          take: 2,
        });
        return rows.length === 1 ? rows[0] : null;
      })();
  if (!row?.logo || !row.logoType || !(LOGO_TYPES as readonly string[]).includes(row.logoType))
    return null;
  return { bytes: row.logo, type: row.logoType };
}

/** Участник текущего запроса, если модуль организации включён. */
export async function moduleActor(key: ModuleKey) {
  const a = await actor(await headers());
  requireModule(a, key);
  return a;
}
