/** Правила журнала, общие для сервера и интерфейса. */

export const ATTENDANCE = ["PRESENT", "ABSENT", "EXCUSED", "LATE"] as const;
export type AttendanceStatus = (typeof ATTENDANCE)[number];
export const attendanceMark: Record<AttendanceStatus, string> = {
  PRESENT: "+",
  ABSENT: "Н",
  EXCUSED: "П",
  LATE: "О",
};
export const attendanceLabel: Record<AttendanceStatus, string> = {
  PRESENT: "Был",
  ABSENT: "Пропуск",
  EXCUSED: "Уважит.",
  LATE: "Опоздал",
};
/** Склонение: plural(3, ["пропуск", "пропуска", "пропусков"]) → «пропуска». */
export function plural(n: number, forms: [string, string, string]) {
  const t = n % 100, u = n % 10;
  if (t >= 11 && t <= 14) return forms[2];
  return u === 1 ? forms[0] : u >= 2 && u <= 4 ? forms[1] : forms[2];
}
/** Через сколько дней после занятия деканату нужна причина, а преподавателю правка закрыта. */
export const EDIT_WINDOW_DAYS = 7;
const DAY = 86_400_000;

export type JournalRole = "STAFF" | "TEACHER";
export type ChangeKind = "ATTENDANCE" | "GRADE_NEW" | "GRADE_EDIT";
export type Permission = "ok" | "reason" | "future" | "closed";

/**
 * Можно ли менять позицию ячейки и нужна ли причина.
 * - будущие занятия закрыты всем;
 * - отметки и первые оценки: до 7 дней без причины, позже — деканату с причиной, преподавателю нельзя;
 * - исправление или снятие оценки без причины — только в день занятия её автором.
 */
export function journalPermission(p: {
  role: JournalRole;
  kind: ChangeKind;
  lessonStart: number;
  now: number;
  sameDay?: boolean;
  sameAuthor?: boolean;
}): Permission {
  if (p.now < p.lessonStart) return "future";
  const late = p.now - p.lessonStart > EDIT_WINDOW_DAYS * DAY;
  if (late && p.role === "TEACHER") return "closed";
  if (p.kind === "GRADE_EDIT") return p.sameDay && p.sameAuthor ? "ok" : "reason";
  return late ? "reason" : "ok";
}

/** Ячейка CSV для Excel: «;» как разделитель, формулы и «+» в начале экранируются. */
export function csvCell(value: string | number | null | undefined) {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r\n]/.test(s)) s = "'" + s;
  return /[;"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
