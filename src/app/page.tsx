import { Term } from "@/app/org-term";
import Link from "next/link";
import { BrandedShell } from "./branded-shell";
import { Icon } from "./ui-icon";
export default function Home() {
  return (
    <BrandedShell landing>
      <p className="eyebrow">Знакомство с Кампусом</p>
      <h2 className="landing-title">Посмотрите, как работает Кампус</h2>

      <ul className="public-features">
        <li>
          <Icon name="calendar" />
          <span>Своя группа. Актуальное расписание.</span>
        </li>
        <li>
          <Icon name="book" />
          <span>Учебные результаты и зачёты.</span>
        </li>
        <li>
          <Icon name="document" />
          <span>Обращения и ответы <Term k="officeGen" />.</span>
        </li>
      </ul>
      <nav aria-label="Доступ к платформе">
        <Link className="card-action" href="/login">
          Войти в Кампус <Icon name="arrow" />
        </Link>
        <Link className="landing-register" href="/register">
          Регистрация студента
        </Link>
      </nav>
    </BrandedShell>
  );
}
