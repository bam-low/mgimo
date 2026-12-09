import { actor, staff, sameOrigin, readJSON, limited, failure } from "@/server/security";
import { setOnlineLink } from "@/server/schedule";

/** Ссылка на вебинар у пары или у всей серии занятий. Только сотрудник. */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const a = await actor(request.headers);
    staff(a);
    await limited("schedule-write:" + a.user.id, 60, 60000);
    return Response.json(
      await setOnlineLink(a.user.id, a.membership.universityId, await readJSON(request)),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return failure(e);
  }
}
