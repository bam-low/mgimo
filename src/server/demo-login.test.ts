import { expect, it } from "vitest";
import { demoRoles } from "./demo-login";

const pw = "x".repeat(16);
it("быстрый вход выключен по умолчанию", () => {
  expect(demoRoles({})).toEqual([]);
  expect(demoRoles({ DEMO_QUICK_LOGIN: "" , DEMO_STAFF_PASSWORD: pw })).toEqual([]);
});
it("включаются только перечисленные роли с паролем в окружении", () => {
  expect(
    demoRoles({ DEMO_QUICK_LOGIN: "student, teacher", DEMO_STUDENT1_PASSWORD: pw, DEMO_STAFF_PASSWORD: pw }),
  ).toEqual(["student"]);
  expect(
    demoRoles({
      DEMO_QUICK_LOGIN: "STAFF,student,admin",
      DEMO_STUDENT1_PASSWORD: pw,
      DEMO_STAFF_PASSWORD: pw,
    }),
  ).toEqual(["student", "staff"]);
  expect(demoRoles({ DEMO_QUICK_LOGIN: "student", DEMO_STUDENT1_PASSWORD: "short" })).toEqual([]);
});
