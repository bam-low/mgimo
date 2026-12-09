// Быстрый вход на демо-стенде: кнопки «Войти как …». Пароли остаются на сервере.
export const DEMO_ACCOUNTS = {
  student: { email: "student1@example.test", env: "DEMO_STUDENT1_PASSWORD", label: "Студент", home: "/today" },
  teacher: { email: "teacher@example.test", env: "DEMO_TEACHER_PASSWORD", label: "Преподаватель", home: "/teacher" },
  staff: { email: "staff@example.test", env: "DEMO_STAFF_PASSWORD", label: "Сотрудник", home: "/staff/structure" },
} as const;
export type DemoRole = keyof typeof DEMO_ACCOUNTS;

/**
 * DEMO_QUICK_LOGIN — список ролей через запятую (например «student,teacher»).
 * Пусто или не задано — выключено. Роль без пароля в окружении не показывается.
 */
export function demoRoles(env: Record<string, string | undefined> = process.env): DemoRole[] {
  const wanted = (env.DEMO_QUICK_LOGIN ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase());
  return (Object.keys(DEMO_ACCOUNTS) as DemoRole[]).filter(
    (r) => wanted.includes(r) && (env[DEMO_ACCOUNTS[r].env] ?? "").length >= 12,
  );
}
