import { z } from "zod";
import { auth } from "@/server/auth";
import { sameOrigin, readJSON, limited, requestSource, failure, Denied } from "@/server/security";
import { DEMO_ACCOUNTS, demoRoles } from "@/server/demo-login";
export const dynamic = "force-dynamic";

const input = z.object({ role: z.enum(["student", "teacher", "staff"]) }).strict();

/** Вход демо-аккаунтом одной кнопкой. Работает, только если роль включена в DEMO_QUICK_LOGIN. */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const { role } = input.parse(await readJSON(request));
    if (!demoRoles().includes(role)) throw new Denied(404);
    const source = requestSource(request);
    await limited(JSON.stringify(["demo-login", source]), 30, 60000);
    const account = DEMO_ACCOUNTS[role];
    const login = await auth.api.signInEmail({
      headers: request.headers,
      body: { email: account.email, password: process.env[account.env]! },
      asResponse: true,
    });
    if (!login.ok) throw new Denied(503);
    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const cookie of login.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
    return Response.json({ home: account.home }, { headers });
  } catch (e) {
    return failure(e);
  }
}
