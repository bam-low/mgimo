import { expect, it } from "vitest";
import { buildCalendar, foldLine, icsDate, icsText } from "./ics";

it("экранирует спецсимволы и не даёт внедрить свои поля", () => {
  expect(icsText("Пара; ауд. 1,2\\3")).toBe("Пара\\; ауд. 1\\,2\\\\3");
  expect(icsText("строка\nEND:VEVENT\r\nBEGIN:VEVENT")).toBe("строка\\nEND:VEVENT\\nBEGIN:VEVENT");
});

it("переносит длинные строки по 75 октетов, не разрывая буквы", () => {
  const line = "SUMMARY:" + "Ж".repeat(100);
  const folded = foldLine(line);
  for (const part of folded.split("\r\n"))
    expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
  expect(folded.split("\r\n").map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
});

it("время в UTC, отменённая пара помечена, ссылка только https", () => {
  const ics = buildCalendar(
    "Колледж",
    "Europe/Moscow",
    [
      {
        uid: "lesson-1@campus",
        title: "Математика",
        startsAt: new Date("2026-12-07T06:00:00Z"),
        endsAt: new Date("2026-12-07T07:30:00Z"),
        location: "Аудитория 101",
        description: "",
        url: "javascript:alert(1)",
        cancelled: true,
        sequence: 3,
        updatedAt: new Date("2026-12-06T10:00:00Z"),
      },
    ],
    new Date("2026-12-06T12:00:00Z"),
  );
  expect(ics).toContain("DTSTART:20261207T060000Z\r\n");
  expect(ics).toContain("STATUS:CANCELLED");
  expect(ics).toContain("SUMMARY:Отменено: Математика");
  expect(ics).toContain("SEQUENCE:3");
  expect(ics).not.toContain("javascript");
  expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
  expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  expect(icsDate(new Date("2026-01-02T03:04:05.678Z"))).toBe("20260102T030405Z");
});
