import Link from "next/link";
import { Icon } from "./ui-icon";

/** «Требует внимания»: четыре плитки со счётчиками, каждая ведёт в свой раздел. */
export function StaffAttention({
  counts,
}: {
  counts: {
    submitted: number;
    inProgress: number;
    portfolio: number;
    enrollment: number;
  };
}) {
  const tiles = [
    {
      href: "/staff/applications?status=SUBMITTED",
      icon: "document",
      label: "Новые заявки",
      value: counts.submitted,
      note: counts.submitted ? "ждут ответа" : "новых нет",
      tone: counts.submitted ? "warn" : undefined,
    },
    {
      href: "/staff/applications?status=IN_PROGRESS",
      icon: "clock",
      label: "В работе",
      value: counts.inProgress,
      note: counts.inProgress ? "заявок не закрыто" : "всё закрыто",
    },
    {
      href: "/staff/portfolio",
      icon: "award",
      label: "Портфолио",
      value: counts.portfolio,
      note: counts.portfolio ? "на модерации" : "очередь пуста",
      tone: counts.portfolio ? "info" : undefined,
    },
    {
      href: "/staff",
      icon: "people",
      label: "Прикрепления",
      value: counts.enrollment,
      note: counts.enrollment ? "запросов студентов" : "запросов нет",
      tone: counts.enrollment ? "warn" : undefined,
    },
  ] as const;
  return (
    <nav className="home-stats staff-attention" aria-label="Требует внимания">
      {tiles.map((t) => (
        <Link
          key={t.label}
          href={t.href}
          className="stat-tile"
          data-tone={"tone" in t ? t.tone : undefined}
        >
          <span className="stat-label">
            <Icon name={t.icon} /> {t.label}
          </span>
          <strong className="stat-value">{t.value}</strong>
          <span className="stat-note">{t.note}</span>
        </Link>
      ))}
    </nav>
  );
}
