import { NotificationBadge } from "./notification-badge";
import Link from "next/link";
import { Logout } from "./forms";
import { Icon, type IconName } from "./ui-icon";
export function AppNav({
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
  };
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
            label: "Студенты",
            short: "Студенты",
            icon: "people",
          },
          { href: "/staff/applications", label: "Заявки", icon: "document" },
          {
            href: "/staff/announcements",
            label: "Объявления",
            short: "Новости",
            icon: "megaphone",
          },
          {
            href: "/staff/portfolio",
            label: "Портфолио",
            icon: "award",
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
          { href: "/applications", label: "Заявки", icon: "document" },
          {
            href: "/portfolio",
            label: "Портфолио",
            icon: "award",
            desktopOnly: true,
          },
          { href: "/cabinet", label: "Профиль", icon: "user" },
        ];
  return (
    <>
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
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand SVG */}
          <img
            className="brand-logo"
            src="/brand/campus-logo.svg"
            alt="Кампус"
            width={115}
            height={38}
          />
          <span className="brand-sub">Цифровой деканат</span>
        </Link>
        <span className="edition">
          {role === "STAFF" ? "ДЕКАНАТ" : role === "TEACHER" ? "ПРЕПОДАВАТЕЛЬ" : "СТУДЕНТ"}
        </span>
        <div className="masthead-actions">
          {role === "STUDENT" && <NotificationBadge />}
          <Logout />
        </div>
      </header>
      <nav className="campus-nav" aria-label="Разделы платформы">
        {links
          .filter((l) => role !== "STUDENT" || canStudy || l.href === "/cabinet")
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
          <small>Кампус</small>
        </span>
      </nav>
    </>
  );
}
