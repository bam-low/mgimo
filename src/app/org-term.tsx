import { currentOrg } from "@/server/organization";
import { termsFor, type Terms } from "@/lib/terms";

/** Слово из набора терминов организации: «Деканат», «Учебная часть», «Администрация». */
export async function Term({ k, lower = false }: { k: keyof Terms; lower?: boolean }) {
  const org = await currentOrg();
  const word = (org?.terms ?? termsFor("UNIVERSITY"))[k];
  return <>{lower ? word.toLowerCase() : word}</>;
}
