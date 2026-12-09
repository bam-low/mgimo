import { createHash } from "node:crypto";
import { limited, failure } from "@/server/security";
import { calendarFeed, feedToken } from "@/server/calendar";
export const dynamic = "force-dynamic";

/** Подписка на расписание: календарь сам забирает файл по секретной ссылке. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    if (!feedToken.test(token)) return new Response(null, { status: 404 });
    const key = createHash("sha256").update(token).digest("hex").slice(0, 32);
    await limited("calendar-feed:" + key, 60, 15 * 60000);
    return new Response(await calendarFeed(token), {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="schedule.ics"',
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
