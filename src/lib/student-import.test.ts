import { describe, expect, it } from "vitest";
import { groupKey, studentRows } from "./student-import";

describe("studentRows", () => {
  it("пропускает заголовок и нормализует почту", () => {
    const rows = studentRows([
      ["Фамилия", "Имя", "Почта", "Группа"],
      [" Смирнова ", "Анна", "Anna@Example.TEST", "ИТ-101"],
    ]);
    expect(rows).toEqual([
      { line: 2, lastName: "Смирнова", firstName: "Анна", email: "anna@example.test", group: "ИТ-101", errors: [] },
    ]);
  });
  it("отмечает ошибки по каждой строке и повтор почты", () => {
    const rows = studentRows([
      ["Иванов", "", "ivan@example.test", "ИТ-101"],
      ["Петров", "Пётр", "not-mail", ""],
      ["Сидоров", "Сидор", "IVAN@example.test", "ИТ-101"],
      ["123", "Анна-Мария", "a@example.test", "ИТ-101"],
    ]);
    expect(rows[0].errors).toEqual(["имя"]);
    expect(rows[1].errors).toEqual(["почта", "группа"]);
    expect(rows[2].errors).toEqual(["почта повторяется (строка 1)"]);
    expect(rows[3].errors).toEqual(["фамилия"]);
  });
  it("сравнивает группы без учёта регистра, пробелов и «ё»", () => {
    expect(groupKey("  Группа   Ёлка ")).toBe(groupKey("группа елка"));
  });
});
