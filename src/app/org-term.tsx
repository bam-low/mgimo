import { currentOrg } from "@/server/organization";
import { termsFor, type Terms } from "@/lib/terms";

/** Слово из набора терминов организации: «Деканат», «Учебная часть», «Администрация». */
export async function Term({ k }: { k: keyof Terms }) {
  const org = await currentOrg();
  return <>{(org?.terms ?? termsFor("UNIVERSITY"))[k]}</>;
}
