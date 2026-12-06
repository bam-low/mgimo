import Link from "next/link";
import { BrandedShell } from "../../branded-shell";
import { JoinForm } from "../../access-forms";
import { inspectLink } from "@/server/access";
import { Denied } from "@/server/errors";
export const dynamic = "force-dynamic";

const roleText = {
  GROUP_INVITE: "студента",
  STUDENT_INVITE: "студента",
  TEACHER_INVITE: "преподавателя",
  STAFF_INVITE: "сотрудника",
  PASSWORD_RESET: "",
} as const;

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let info: Awaited<ReturnType<typeof inspectLink>> | null = null;
  let problem = "";
  try {
    info = await inspectLink(token, "join");
  } catch (e) {
    if (!(e instanceof Denied)) throw e;
    problem = e.message;
  }
  return (
    <BrandedShell>
      <p className="eyebrow">Приглашение</p>
      {info ? (
        <>
          <h1>Регистрация {roleText[info.kind]}</h1>
          <p className="public-intro">
            {info.organization}
            {info.group ? ` · группа ${info.group}` : ""}
            {info.teacher ? ` · ${info.teacher}` : ""}
          </p>
          <JoinForm token={token} email={info.email} firstName={info.firstName} lastName={info.lastName} />
          <Link className="public-switch" href="/login">
            Уже есть аккаунт? Войти
          </Link>
        </>
      ) : (
        <>
          <h1>Ссылка не работает</h1>
          <p className="public-intro">{problem}</p>
          <Link className="public-switch" href="/login">
            Ко входу
          </Link>
        </>
      )}
    </BrandedShell>
  );
}
