import { actor, staff, sameOrigin, readJSON, limited, failure } from "@/server/security";
import { updateOrganization } from "@/server/organization";

const BODY_LIMIT = 300_000;

/** Настройки организации: название, вид, цвет, логотип, модули. Только сотрудник. */
export async function POST(request: Request) {
  try {
    sameOrigin(request, BODY_LIMIT);
    const a = await actor(request.headers);
    staff(a);
    await limited("org-settings:" + a.user.id, 20, 60000);
    return Response.json(await updateOrganization(a, await readJSON(request, BODY_LIMIT)), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
