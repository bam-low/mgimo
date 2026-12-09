import { describe, expect, it } from "vitest";
import { csvCell, journalPermission, plural } from "./journal-rules";

const DAY = 86_400_000;
const now = Date.parse("2026-12-04T12:00:00Z");

describe("journalPermission", () => {
  it("закрывает будущие занятия всем", () => {
    for (const role of ["STAFF", "TEACHER"] as const)
      expect(journalPermission({ role, kind: "ATTENDANCE", lessonStart: now + 60_000, now })).toBe("future");
  });
  it("до 7 дней отметки и первые оценки — без причины", () => {
    const lessonStart = now - 7 * DAY;
    expect(journalPermission({ role: "TEACHER", kind: "ATTENDANCE", lessonStart, now })).toBe("ok");
    expect(journalPermission({ role: "STAFF", kind: "GRADE_NEW", lessonStart, now })).toBe("ok");
  });
  it("позже 7 дней: преподавателю закрыто, деканату — с причиной", () => {
    const lessonStart = now - 7 * DAY - 1;
    expect(journalPermission({ role: "TEACHER", kind: "ATTENDANCE", lessonStart, now })).toBe("closed");
    expect(journalPermission({ role: "STAFF", kind: "ATTENDANCE", lessonStart, now })).toBe("reason");
  });
  it("исправление оценки без причины — только автором в день занятия", () => {
    const lessonStart = now - 3_600_000;
    expect(journalPermission({ role: "TEACHER", kind: "GRADE_EDIT", lessonStart, now, sameDay: true, sameAuthor: true })).toBe("ok");
    expect(journalPermission({ role: "TEACHER", kind: "GRADE_EDIT", lessonStart, now, sameDay: true, sameAuthor: false })).toBe("reason");
    expect(journalPermission({ role: "STAFF", kind: "GRADE_EDIT", lessonStart, now, sameDay: false, sameAuthor: true })).toBe("reason");
  });
});

describe("csvCell", () => {
  it("экранирует формулы, «+» и разделители", () => {
    expect(csvCell("+")).toBe("'+");
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell("Н 5;4")).toBe('"Н 5;4"');
    expect(csvCell('зач: "доклад"')).toBe('"зач: ""доклад"""');
    expect(csvCell(null)).toBe("");
    expect(csvCell(4.5)).toBe("4.5");
  });
});

describe("plural", () => {
  it("склоняет числительные", () => {
    const f: [string, string, string] = ["пропуск", "пропуска", "пропусков"];
    expect([0, 1, 2, 5, 11, 12, 21, 22, 25, 101].map((n) => plural(n, f))).toEqual([
      "пропусков", "пропуск", "пропуска", "пропусков", "пропусков", "пропусков", "пропуск", "пропуска", "пропусков", "пропуск",
    ]);
  });
});
