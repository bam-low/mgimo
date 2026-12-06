import { z } from "zod";
import { actor, sameOrigin, readJSON, limited, failure } from "@/server/security";
import { renewCalendarLink, revokeCalendarLink } from "@/server/calendar";

const input = z.object({ action: z.enum(["RENEW", "REVOKE"]) }).strict();

/** Своя ссылка подписки на календарь: выпустить новую или отключить. */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const a = await actor(request.headers);
    await limited("calendar-link:" + a.user.id, 10, 60000);
    const d = input.parse(await readJSON(request));
    const result = d.action === "RENEW" ? await renewCalendarLink(a) : await revokeCalendarLink(a);
    return Response.json(result, {
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    });
  } catch (e) {
    return failure(e);
  }
}
