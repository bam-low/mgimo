import { Term } from "@/app/org-term";
import { Workspace } from "../../workspace";
import { headers } from "next/headers";
import { actor, staff } from "@/server/security";
import { protectedPage } from "@/server/page";
import { staffStructure } from "@/server/structure";
import { AppNav } from "../../app-nav";
import { StructureEditor } from "../../structure-forms";
import { RefreshContext } from "../../forms";
import { staffAttention } from "@/server/staff-attention";
import { StaffAttention } from "../../staff-attention";
export const dynamic = "force-dynamic";
export default async function Page() {
  const { tree, attention, kind } = await protectedPage(async () => {
    const a = await actor(await headers());
    staff(a);
    const [tree, attention] = await Promise.all([
      staffStructure(a.membership.universityId),
      staffAttention(a),
    ]);
    return { tree, attention, kind: a.membership.university.kind };
  });
  return (
    <main className="campus-shell">
      <AppNav role="STAFF" active="/staff/structure" />
      <Workspace>
        <div className="account-line">
          <span>Рабочее пространство сотрудника</span>
        </div>
        <RefreshContext />
        <StaffAttention counts={attention} />
        <header className="editorial-heading">
          <p className="eyebrow"><Term k="office" /> / Структура</p>
          <h1>Учебная структура</h1>
          <p>
            <Term k="faculties" />, <Term k="programs" lower /> и группы — в одном контексте.
          </p>
        </header>
        <p className="notice">
          Деактивация закрывает учебный доступ всей вложенной структуры.
          Запросы, прикрепления и история сохраняются; перенос в другой вуз или
          направление здесь не выполняется.
        </p>
        <StructureEditor tree={tree} kind={kind} />
      </Workspace>
    </main>
  );
}
