import { actor, failure } from "@/server/security";
import { exportJournal } from "@/server/journal";

/** Выгрузка журнала в CSV для Excel. */
export async function GET(request: Request) {
  try {
    const a = await actor(request.headers);
    const q = new URL(request.url).searchParams;
    const file = await exportJournal(a, {
      groupId: q.get("groupId") ?? undefined,
      subjectId: q.get("subjectId") ?? undefined,
      from: q.get("from") ?? undefined,
      to: q.get("to") ?? undefined,
    });
    return new Response(file.body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file.name}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
