import Link from "next/link";
import { AuthForm } from "../forms";
import { PublicShell } from "../public-shell";
export const dynamic = "force-dynamic";
export default function Page() {
  const open = process.env.DEMO_REGISTRATION !== "off";
  return (
    <PublicShell>
      <p className="eyebrow">С возвращением</p>
      <h1>Вход в Кампус</h1>
      <p className="public-intro">Всё, что нужно для вашего учебного дня.</p>
      <AuthForm />
      {open ? (
        <Link className="public-switch" href="/register">
          Регистрация студента
        </Link>
      ) : (
        <p className="public-note">
          Нет аккаунта? Откройте ссылку-приглашение от администрации или попросите её.
        </p>
      )}
    </PublicShell>
  );
}
