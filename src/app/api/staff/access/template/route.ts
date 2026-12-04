import { actor, staff, failure } from "@/server/security";
import { importTemplateCsv } from "@/server/access";

/** Шаблон списка учащихся для импорта (CSV для Excel). */
export async function GET(request: Request) {
  try {
    staff(await actor(request.headers));
    return new Response(importTemplateCsv(), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="campus-students-template.csv"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
