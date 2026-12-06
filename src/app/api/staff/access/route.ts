import {
  actor,
  staff,
  sameOrigin,
  readJSON,
  limited,
  failure,
} from "@/server/security";
import { changeAccess } from "@/server/access";

/** Приглашения, импорт учащихся, сброс пароля и исправление ФИО — только деканат. */
export async function POST(request: Request) {
  try {
    sameOrigin(request, 120_000);
    const a = await actor(request.headers);
    staff(a);
    await limited("access-write:" + a.user.id, 60, 60000);
    return Response.json(await changeAccess(a, await readJSON(request, 120_000)), {
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    });
  } catch (e) {
    return failure(e);
  }
}
