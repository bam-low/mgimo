import Link from "next/link";
import { BrandedShell } from "../../branded-shell";
import { ResetForm } from "../../access-forms";
import { inspectLink } from "@/server/access";
import { Denied } from "@/server/errors";
export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let problem = "";
  try {
    await inspectLink(token, "reset");
  } catch (e) {
    if (!(e instanceof Denied)) throw e;
    problem = e.message;
  }
  return (
    <BrandedShell>
      <p className="eyebrow">Смена пароля</p>
      {problem ? (
        <>
          <h1>Ссылка не работает</h1>
          <p className="public-intro">{problem}</p>
        </>
      ) : (
        <>
          <h1>Новый пароль</h1>
          <p className="public-intro">Задайте новый пароль для входа в Кампус.</p>
          <ResetForm token={token} />
        </>
      )}
      <Link className="public-switch" href="/login">
        Ко входу
      </Link>
    </BrandedShell>
  );
}
