import { headers } from "next/headers";
import { actor, failure } from "@/server/security";
import { organizationLogo } from "@/server/organization";

/** Логотип организации. Не секрет: виден и на странице входа. */
export async function GET() {
  try {
    let universityId: string | undefined;
    try {
      universityId = (await actor(await headers())).membership.universityId;
    } catch {
      universityId = undefined;
    }
    const logo = await organizationLogo(universityId);
    if (!logo) return new Response(null, { status: 404 });
    return new Response(Buffer.from(logo.bytes), {
      headers: {
        "Content-Type": logo.type,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
