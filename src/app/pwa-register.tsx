"use client";
import { useEffect } from "react";

/** Регистрирует service worker в собранной версии; в режиме разработки он мешал бы обновлениям. */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}

/** Выход: удалить из кеша страницы с личным расписанием. */
export async function clearOfflineCache() {
  try {
    navigator.serviceWorker?.controller?.postMessage("campus:logout");
    if ("caches" in window) await caches.delete("campus-pages-v1");
  } catch {
    // Кеш недоступен (приватный режим) — выходу это не мешает.
  }
}
