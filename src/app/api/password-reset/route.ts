import {
  sameOrigin,
  readJSON,
  limited,
  requestSource,
  failure,
} from "@/server/security";
import { resetPassword } from "@/server/access";
export const dynamic = "force-dynamic";

/** Новый пароль по одноразовой ссылке от сотрудника. */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const source = requestSource(request);
    await limited(JSON.stringify(["reset-source", source]), 20, 15 * 60000);
    return Response.json(await resetPassword(await readJSON(request)), {
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    });
  } catch (e) {
    return failure(e);
  }
}
