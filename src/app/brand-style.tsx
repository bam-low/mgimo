import type { OrgView } from "@/server/organization";

/**
 * Фирменный цвет организации поверх токенов дизайна. Значение проверено на сервере
 * (#RRGGBB), поэтому безопасно попадает в CSS.
 */
export function BrandStyle({ org }: { org: OrgView | null }) {
  if (!org?.palette.custom) return null;
  const p = org.palette;
  const css = `:root{--brand:${p.brand};--brand-h:${p.strong};--soft:${p.soft};--rose:${p.soft}}`;
  return <style>{css}</style>;
}
