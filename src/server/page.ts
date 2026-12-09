import { redirect, notFound } from "next/navigation";
import { headers } from "next/headers";
import { Denied, reportFailure } from "./errors";
import { actor, staff, studentAccess, teacherAccess } from "./security";

type Actor = Awaited<ReturnType<typeof actor>>;

// Signed-in user opened a page of the other role: send them to their own home
// instead of the login form. Only a home whose own check passes is returned,
// so a pending or blocked account can never loop between redirects.
export function homeFor(a: Actor | null): string {
  if (!a) return "/login";
  const passes = (check: (x: Actor) => unknown) => {
    try {
      check(a);
      return true;
    } catch {
      return false;
    }
  };
  if (passes(staff)) return "/staff";
  if (passes(teacherAccess)) return "/teacher";
  if (passes(studentAccess)) return "/today";
  return "/login";
}

async function currentHome() {
  try {
    return homeFor(await actor(await headers()));
  } catch {
    return "/login";
  }
}

// Keep redirects outside load(): only actual authentication/authorization failures
// redirect; a database outage must not look like an expired session.
export async function protectedPage<T>(load: () => Promise<T>): Promise<T> {
  let denied: Denied | null = null;
  try {
    return await load();
  } catch (e) {
    if (!(e instanceof Denied)) reportFailure(e);
    else denied = e;
  }
  if (denied) {
    if (denied.status === 404) notFound();
    redirect(denied.status === 403 ? await currentHome() : "/login");
  }
  // Deliberately omit the original cause: Next logs page errors.
  throw new Error("Сервис временно недоступен. Повторите попытку.");
}
