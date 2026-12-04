import { it, expect, vi, afterEach, beforeEach } from "vitest";
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Error("REDIRECT:" + to);
  },
  notFound: () => {
    throw Error("NOT_FOUND");
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const { session, findUser } = vi.hoisted(() => ({ session: vi.fn(), findUser: vi.fn() }));
vi.mock("../server/auth", () => ({ auth: { api: { getSession: session } } }));
vi.mock("../server/db", () => ({ db: { user: { findUnique: findUser } } }));
import { protectedPage } from "../server/page";
import { Denied } from "../server/errors";

function account(role: "STUDENT" | "STAFF", status = "APPROVED", enrolled = true) {
  const group = { active: true, program: { active: true, faculty: { active: true, universityId: "u1" } } };
  return {
    id: "x",
    active: true,
    memberships: [{ role, status, universityId: "u1", university: { active: true }, enrollments: enrolled ? [{ group }] : [] }],
  };
}
const forbidden = () =>
  protectedPage(async () => {
    throw new Denied(403);
  });

beforeEach(() => {
  session.mockReset();
  findUser.mockReset();
});
afterEach(() => vi.restoreAllMocks());

it("only denies redirect; outages have a safe retryable boundary without leaking cause", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(
    protectedPage(async () => {
      throw new Denied(401);
    }),
  ).rejects.toThrow("REDIRECT:/login");
  await expect(
    protectedPage(async () => {
      throw new Denied(404);
    }),
  ).rejects.toThrow("NOT_FOUND");
  await expect(
    protectedPage(async () => {
      throw Error("postgresql://private:secret@example.test");
    }),
  ).rejects.toThrow("Сервис временно недоступен");
  expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
  expect(await protectedPage(async () => 42)).toBe(42);
});

it("a signed-in user on a page of the other role goes to their own home", async () => {
  session.mockResolvedValue({ user: { id: "x" }, session: { id: "s" } });
  findUser.mockResolvedValue(account("STUDENT"));
  await expect(forbidden()).rejects.toThrow("REDIRECT:/today");
  findUser.mockResolvedValue(account("STAFF", "APPROVED", false));
  await expect(forbidden()).rejects.toThrow("REDIRECT:/staff");
});

it("accounts without a working home, or without a session, still go to login", async () => {
  session.mockResolvedValue({ user: { id: "x" }, session: { id: "s" } });
  findUser.mockResolvedValue(account("STUDENT", "PENDING"));
  await expect(forbidden()).rejects.toThrow("REDIRECT:/login");
  findUser.mockResolvedValue(account("STUDENT", "APPROVED", false));
  await expect(forbidden()).rejects.toThrow("REDIRECT:/login");
  session.mockResolvedValue(null);
  await expect(forbidden()).rejects.toThrow("REDIRECT:/login");
  session.mockRejectedValue(Error("db down"));
  await expect(forbidden()).rejects.toThrow("REDIRECT:/login");
});
