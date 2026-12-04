import { z } from "zod";

/** Колонки файла списка учащихся в порядке шаблона. */
export const STUDENT_COLUMNS = ["Фамилия", "Имя", "Почта", "Группа"] as const;
export const MAX_STUDENT_ROWS = 300;

export const personName = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[\p{L}][\p{L}\p{M}' .-]*$/u, "Только буквы, пробел, дефис и апостроф");
export const emailAddress = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email());

export type StudentRow = {
  line: number;
  lastName: string;
  firstName: string;
  email: string;
  group: string;
  errors: string[];
};

const norm = (s: string) =>
  s
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("ru-RU")
    .replaceAll("ё", "е");

/** Сравнение названий групп без учёта регистра, пробелов и «ё». */
export const groupKey = norm;

/**
 * Строки таблицы (уже разобранного CSV) → учащиеся с ошибками по каждой строке.
 * Первая строка считается заголовком, если в ней есть слово «почта» или «email».
 */
export function studentRows(table: string[][]): StudentRow[] {
  const first = table[0]?.map(norm) ?? [];
  const header = first.some((c) => c.includes("почта") || c.includes("email"));
  const body = header ? table.slice(1) : table;
  const seen = new Map<string, number>();
  return body.map((cells, i) => {
    const line = i + (header ? 2 : 1);
    const [lastName = "", firstName = "", email = "", group = ""] = cells.map(
      (c) => c.normalize("NFKC").trim().replace(/\s+/g, " "),
    );
    const errors: string[] = [];
    if (!personName.safeParse(lastName).success) errors.push("фамилия");
    if (!personName.safeParse(firstName).success) errors.push("имя");
    const mail = emailAddress.safeParse(email);
    if (!mail.success) errors.push("почта");
    if (!group) errors.push("группа");
    const address = mail.success ? mail.data : email.toLowerCase();
    if (mail.success) {
      const before = seen.get(address);
      if (before) errors.push(`почта повторяется (строка ${before})`);
      else seen.set(address, line);
    }
    return { line, lastName, firstName, email: address, group, errors };
  });
}
