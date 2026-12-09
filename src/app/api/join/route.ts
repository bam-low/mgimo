import {
  sameOrigin,
  readJSON,
  limited,
  requestSource,
  failure,
} from "@/server/security";
import { acceptInvite } from "@/server/access";
export const dynamic = "force-dynamic";

/** Регистрация по приглашению: студент, преподаватель или сотрудник. */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const source = requestSource(request);
    await limited(JSON.stringify(["join-source", source]), 20, 15 * 60000);
    const result = await acceptInvite(await readJSON(request), request.headers);
    return Response.json(result, {
      status: 201,
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    });
  } catch (e) {
    return failure(e);
  }
}
