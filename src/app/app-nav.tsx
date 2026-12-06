import { NotificationBadge } from "./notification-badge";
import Link from "next/link";
import { Logout } from "./forms";
import { Icon, type IconName } from "./ui-icon";
import { currentOrg } from "@/server/organization";
import { termsFor, type ModuleKey } from "@/lib/terms";
import { BrandStyle } from "./brand-style";

export async function AppNav({
  role,
  active,
  canStudy = true,
}: {
  role: "STUDENT" | "STAFF" | "TEACHER";
  active: string;
  canStudy?: boolean;
}) {
  type NavLink = {
    href: string;
    label: string;
    icon: IconName;
    /** Короткая подпись для нижнего меню телефона. */
    short?: string;
    /** На телефоне раздел открывается с главной, нижнее меню не перегружаем. */
    desktopOnly?: boolean;
    /** Раздел выключаемого модуля: пропадает, если организация его выключила. */
    module?: ModuleKey;
  };
  const org = await currentOrg();
  const t = org?.terms ?? termsFor("UNIVERSITY");
  const links: NavLink[] =
    role === "TEACHER"
      ? [
          { href: "/teacher", label: "Сегодня", icon: "home" },
          { href: "/teacher/journal", label: "Журнал", icon: "book" },
          { href: "/teacher/profile", label: "Профиль", icon: "user" },
        ]
      : role === "STAFF"
      ? [
          {
            href: "/staff/structure",
            label: "Учебная структура",
            short: "Структура",
            icon: "structure",
          },
          {
            href: "/staff/schedule",
            label: "Расписание",
            short: "Пары",
            icon: "calendar",
          },
          {
            href: "/staff/grades",
            label: "Успеваемость",
            short: "Оценки",
            icon: "book",
          },
          {
            href: "/staff",
            label: t.students,
            short: t.students,
            icon: "people",
          },
          { href: "/staff/applications", label: "Заявки", icon: "document", module: "applications" },
          {
            href: "/staff/announcements",
            label: "Объявления",
            short: "Новости",
            icon: "megaphone",
            module: "announcements",
          },
          {
            href: "/staff/portfolio",
            label: "Портфолио",
            icon: "award",
            desktopOnly: true,
            module: "portfolio",
          },
          {
            href: "/staff/settings",
            label: "Настройки",
            icon: "settings",
            desktopOnly: true,
          },
        ]
      : [
          { href: "/today", label: "Главная", icon: "home" },
          {
            href: "/announcements",
            label: "Объявления",
            icon: "megaphone",
            desktopOnly: true,
            module: "announcements",
          },
          {
            href: "/schedule",
            label: "Расписание",
            short: "Пары",
            icon: "calendar",
          },
          {
            href: "/grades",
            label: "Успеваемость",
            short: "Оценки",
            icon: "book",
          },
          { href: "/applications", label: "Заявки", icon: "document", module: "applications" },
          {
            href: "/portfolio",
            label: "Портфолио",
            icon: "award",
            desktopOnly: true,
            module: "portfolio",
          },
          { href: "/cabinet", label: "Профиль", icon: "user" },
        ];
  return (
    <>
      <BrandStyle org={org} />
      <a className="skip-link" href="#workspace">
        К содержанию
      </a>
      <header className="campus-masthead" data-role={role}>
        <Link
          className="wordmark"
          href={
            role === "STAFF"
              ? "/staff/structure"
              : role === "TEACHER"
                ? "/teacher"
                : canStudy
                ? "/today"
                : "/cabinet"
          }
        >
          {org?.logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- логотип организации из базы
            <img className="brand-logo brand-logo-custom" src={org.logo} alt={org.name} height={38} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- static brand SVG
            <img
              className="brand-logo"
              src="/brand/campus-logo.svg"
              alt="Кампус"
              width={115}
              height={38}
            />
          )}
          <span className="brand-sub">{org?.tagline ?? t.tagline}</span>
        </Link>
        <span className="edition">
          {role === "STAFF" ? t.officeBadge : role === "TEACHER" ? "ПРЕПОДАВАТЕЛЬ" : t.studentBadge}
        </span>
        <div className="masthead-actions">
          {role === "STUDENT" && <NotificationBadge />}
          {role === "STAFF" && (
            <Link className="masthead-settings" href="/staff/settings" aria-label="Настройки организации" prefetch={false}>
              <Icon name="settings" />
            </Link>
          )}
          <Logout />
        </div>
      </header>
      <nav className="campus-nav" aria-label="Разделы платформы">
        {links
          .filter((l) => role !== "STUDENT" || canStudy || l.href === "/cabinet")
          .filter((l) => !l.module || !org || org.modules[l.module])
          .map((l) => (
            <Link
              href={l.href}
              key={l.href}
              prefetch={false}
              // Видимая подпись входит в имя ссылки (WCAG 2.5.3): «Пары» на телефоне, «Расписание» на компьютере.
              aria-label={l.short ? `${l.short}, ${l.label}` : l.label}
              aria-current={active === l.href ? "page" : undefined}
              className={l.desktopOnly ? "nav-desktop-only" : undefined}
            >
              <Icon name={l.icon} />
              <span className={l.short ? "nav-grades-label" : undefined}>
                {l.short ? (
                  <>
                    <span className="nav-label-full">{l.label}</span>
                    <span className="nav-label-short" aria-hidden="true">
                      {l.short}
                    </span>
                  </>
                ) : (
                  l.label
                )}
              </span>
            </Link>
          ))}
        <span className="nav-context">
          {role === "STUDENT" ? "Ваш учебный день" : "Рабочее пространство"}
          <small>{org?.name ?? "Кампус"}</small>
        </span>
      </nav>
    </>
  );
}
