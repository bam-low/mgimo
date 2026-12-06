import type { MetadataRoute } from "next";
import { publicOrg } from "@/server/organization";

/** Установка на главный экран телефона: название и цвет — организации. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const org = await publicOrg();
  const name = org?.name ?? "Кампус";
  return {
    name,
    short_name: name.length > 12 ? "Кампус" : name,
    description: "Расписание, журнал, оценки и заявки",
    lang: "ru",
    start_url: "/login",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fbf8f4",
    theme_color: org?.palette.brand ?? "#8a3b52",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
