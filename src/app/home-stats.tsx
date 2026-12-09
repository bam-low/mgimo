import Link from "next/link";
import { countdownLabel, examKindLabel } from "@/lib/session";
import { deadlineLeft } from "@/lib/deadlines";
import type { DeadlineItem } from "./deadline-items";
import { Icon } from "./ui-icon";

type Exam = { kind: string; title: string; days: number } | null;

/**
 * Сводка на главной: четыре плитки — сроки, сессия, средний балл, заявки.
 * Каждая плитка ведёт в свой раздел; пустое состояние — одна короткая строка.
 */
export function HomeStats({
  exam,
  deadlines,
  now,
  today,
  average,
  marks,
  applications,
  modules = { deadlines: true, session: true, applications: true },
  sessionLabel = "Сессия",
}: {
  modules?: { deadlines: boolean; session: boolean; applications: boolean };
  sessionLabel?: string;
  exam: Exam;
  deadlines: DeadlineItem[];
  now: string;
  today: string;
  average: number | null;
  marks: number;
  applications: { status: string }[];
}) {
  const open = deadlines.filter((d) => !d.done);
  const nearest = open[0];
  const left = nearest ? deadlineLeft(nearest, now, today) : null;
  const working = applications.filter(
    (a) => a.status === "SUBMITTED" || a.status === "IN_PROGRESS",
  ).length;
  const ready = applications.filter((a) => a.status === "COMPLETED").length;
  return (
    <nav className="home-stats" aria-label="Сводка">
      {modules.deadlines && (
        <Link
          href="/deadlines"
          className="stat-tile"
          data-tone={left?.urgent ? "error" : open.length ? "warn" : undefined}
        >
          <span className="stat-label">
            <Icon name="clock" /> Дедлайны
          </span>
          <strong className="stat-value">{open.length}</strong>
          <span className="stat-note">
            {nearest ? `${nearest.title} · ${left?.label}` : "активных нет"}
          </span>
        </Link>
      )}
      {modules.session && (
        <Link
          href="/grades/session"
          className="stat-tile"
          data-tone={exam ? "info" : undefined}
        >
          <span className="stat-label">
            <Icon name="calendar" /> {sessionLabel}
          </span>
          <strong className="stat-value">
            {exam ? countdownLabel(exam.days) : "—"}
          </strong>
          <span className="stat-note">
            {exam
              ? `${examKindLabel(exam.kind)} · ${exam.title}`
              : "ближайших экзаменов нет"}
          </span>
        </Link>
      )}
      <Link href="/grades" className="stat-tile">
        <span className="stat-label">
          <Icon name="book" /> Средний балл
        </span>
        <strong className="stat-value">
          {average == null
            ? "—"
            : average.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}
        </strong>
        <span className="stat-note">
          {marks ? `оценок: ${marks}` : "оценок пока нет"}
        </span>
      </Link>
      {modules.applications && (
        <Link href="/applications" className="stat-tile">
          <span className="stat-label">
            <Icon name="document" /> Заявки
          </span>
          <strong className="stat-value">{working}</strong>
          <span className="stat-note">
            {working ? "в работе" : "нет в работе"}
            {ready ? ` · готово: ${ready}` : ""}
          </span>
        </Link>
      )}
    </nav>
  );
}
