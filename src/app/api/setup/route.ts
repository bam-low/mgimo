import { sameOrigin, readJSON, limited, requestSource, failure } from "@/server/security";
import { runSetup } from "@/server/setup";
export const dynamic = "force-dynamic";

/** Мастер первого запуска: организация и первый сотрудник. Работает один раз. */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const source = requestSource(request);
    await limited(JSON.stringify(["setup-source", source]), 10, 15 * 60000);
    const result = await runSetup(await readJSON(request), request.headers);
    return Response.json(result, {
      status: 201,
      headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
    });
  } catch (e) {
    return failure(e);
  }
}
