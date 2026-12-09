import Link from "next/link";
import { AuthForm } from "../forms";
import { BrandedShell } from "../branded-shell";
export const dynamic = "force-dynamic";
export default function Page() {
  if (process.env.DEMO_REGISTRATION === "off")
    return (
      <BrandedShell>
        <p className="eyebrow">Регистрация</p>
        <h1>Регистрация по приглашению</h1>
        <p className="public-intro">
          Аккаунты создаются по ссылке от администрации: откройте присланную ссылку или попросите
          её у куратора.
        </p>
        <Link className="public-switch" href="/login">
          Ко входу
        </Link>
      </BrandedShell>
    );
  return (
    <BrandedShell>
      <p className="eyebrow">Знакомство с Кампусом</p>
      <h1>Регистрация студента</h1>
      <p className="public-intro">
        Выберите свой университет и учебную группу. После регистрации деканат
        проверит прикрепление.
      </p>
      <AuthForm register />
      <Link className="public-switch" href="/login">
        Уже есть аккаунт? Войти
      </Link>
    </BrandedShell>
  );
}
