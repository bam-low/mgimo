import {
  actor,
  sameOrigin,
  readJSON,
  limited,
  failure,
} from "@/server/security";
import { readJournal, saveJournal } from "@/server/journal";

const query = (request: Request) => {
  const q = new URL(request.url).searchParams;
  return {
    groupId: q.get("groupId") ?? undefined,
    subjectId: q.get("subjectId") ?? undefined,
    from: q.get("from") ?? undefined,
    to: q.get("to") ?? undefined,
  };
};

/** Сетка журнала: деканат — любая группа, преподаватель — свои. */
export async function GET(request: Request) {
  try {
    const a = await actor(request.headers);
    return Response.json(await readJournal(a, query(request)), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}

/** Пакет изменений журнала: всё или ничего. */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const a = await actor(request.headers);
    await limited("journal-write:" + a.user.id, 120, 60000);
    return Response.json(await saveJournal(a, await readJSON(request)), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
