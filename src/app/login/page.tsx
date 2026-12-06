import Link from "next/link";
import { AuthForm } from "../forms";
import { redirect } from "next/navigation";
import { BrandedShell } from "../branded-shell";
import { setupState } from "@/server/setup";
export const dynamic = "force-dynamic";
export default async function Page() {
  // Новая установка без организации: сначала мастер первого запуска.
  if ((await setupState()).empty) redirect("/setup");
  const open = process.env.DEMO_REGISTRATION !== "off";
  return (
    <BrandedShell>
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
    </BrandedShell>
  );
}
