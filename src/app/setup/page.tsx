import Link from "next/link";
import { redirect } from "next/navigation";
import { setupState } from "@/server/setup";
import { TIMEZONES } from "@/server/organization";
import { PublicShell } from "../public-shell";
import { SetupForm } from "../setup-form";
export const dynamic = "force-dynamic";

export default async function Page() {
  const state = await setupState();
  if (!state.empty) redirect("/login");
  return (
    <PublicShell>
      <h1>Первый запуск</h1>
      {state.configured ? (
        <>
          <p>
            Создайте организацию и аккаунт первого сотрудника. Остальных — студентов,
            преподавателей и коллег — пригласите ссылками после входа.
          </p>
          <SetupForm timezones={[...TIMEZONES]} />
        </>
      ) : (
        <div className="notice">
          <p>
            Мастер закрыт: на сервере не задан ключ установки <code>SETUP_TOKEN</code> (не короче
            16 символов). Добавьте его в файл окружения, перезапустите приложение и откройте эту
            страницу снова.
          </p>
          <p>
            <Link href="/login">Ко входу</Link>
          </p>
        </div>
      )}
    </PublicShell>
  );
}
