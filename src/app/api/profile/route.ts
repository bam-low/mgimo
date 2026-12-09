import {
  actor,
  sameOrigin,
  readJSON,
  limited,
  failure,
} from "@/server/security";
import { renameSelf } from "@/server/access";

/** Человек исправляет своё ФИО. */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const a = await actor(request.headers);
    await limited("profile-write:" + a.user.id, 10, 60000);
    return Response.json(await renameSelf(a, await readJSON(request)), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
