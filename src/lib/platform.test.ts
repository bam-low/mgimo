import { describe, expect, it } from "vitest";
import { platform, platformMetadata } from "./platform";

describe("публичная идентификация платформы", () => {
  it("использует утверждённое рабочее имя в метаданных страницы", () => {
    expect(platform.name).toBe("Кампус");
    expect(platformMetadata.title).toBe(platform.name);
  });

  it("описывает сервис в метаданных без пометок о демо-режиме", () => {
    expect(platformMetadata.description).toBe(platform.description);
    expect(platformMetadata.description).not.toMatch(/вымышлен|конкурс|демонстрац/i);
  });
});
