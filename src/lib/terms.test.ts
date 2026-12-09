import { expect, it } from "vitest";
import {
  DEFAULT_BRAND,
  TERMS,
  brandPalette,
  contrastWithWhite,
  moduleOn,
  termsFor,
  validBrandColor,
} from "./terms";

it("вид организации меняет слова, неизвестный вид — вузовские термины", () => {
  expect(termsFor("COLLEGE").office).toBe("Учебная часть");
  expect(termsFor("CENTER").semester).toBe("Модуль");
  expect(termsFor("CENTER").students).toBe("Слушатели");
  expect(termsFor("<script>")).toBe(TERMS.UNIVERSITY);
  expect(termsFor(null)).toBe(TERMS.UNIVERSITY);
});

it("у всех видов организации одинаковый набор слов", () => {
  const keys = Object.keys(TERMS.UNIVERSITY).sort();
  for (const t of Object.values(TERMS)) expect(Object.keys(t).sort()).toEqual(keys);
});

it("фирменный цвет: только #RRGGBB с контрастом 4.5:1 к белому тексту", () => {
  expect(validBrandColor("#8a3b52")).toBe(true);
  expect(validBrandColor("#1f5c99")).toBe(true);
  expect(validBrandColor("#ffd400")).toBe(false); // жёлтый: белый текст не читается
  expect(validBrandColor("#fff")).toBe(false);
  expect(validBrandColor("red")).toBe(false);
  expect(validBrandColor("#12345g")).toBe(false);
  expect(validBrandColor("#123456;}body{")).toBe(false);
  expect(contrastWithWhite("#000000")).toBeCloseTo(21, 0);
});

it("палитра считается из цвета, недопустимый цвет — цвет по умолчанию", () => {
  const p = brandPalette("#1F5C99");
  expect(p.brand).toBe("#1f5c99");
  expect(p.custom).toBe(true);
  expect(p.strong).toMatch(/^#[0-9a-f]{6}$/);
  expect(p.soft).toMatch(/^#[0-9a-f]{6}$/);
  expect(brandPalette("#ffff00").brand).toBe(DEFAULT_BRAND);
  expect(brandPalette(null).custom).toBe(false);
});

it("модуль выключен, только если он в списке выключенных", () => {
  expect(moduleOn([], "portfolio")).toBe(true);
  expect(moduleOn(null, "portfolio")).toBe(true);
  expect(moduleOn(["portfolio"], "portfolio")).toBe(false);
  expect(moduleOn(["portfolio"], "session")).toBe(true);
});
