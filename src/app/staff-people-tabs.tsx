import Link from "next/link";

/** Раздел «Студенты» сотрудника: прикрепления и приглашения. */
export function StaffPeopleTabs({ active }: { active: "queue" | "access" }) {
  return (
    <nav className="mode-tabs" aria-label="Студенты и доступ">
      <Link href="/staff" aria-current={active === "queue" ? "page" : undefined}>
        Прикрепления
      </Link>
      <Link href="/staff/access" aria-current={active === "access" ? "page" : undefined}>
        Приглашения и доступ
      </Link>
    </nav>
  );
}
