"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./ui-icon";
import type { Lesson } from "@/lib/schedule-time";

/** Ссылка на вебинар у пары: студенты увидят кнопку «Подключиться». */
export function OnlineLinkForm({ lesson }: { lesson: Lesson }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <form
      className="online-link-form"
      key={`${lesson.id}-${lesson.online ?? ""}`}
      aria-label="Онлайн-занятие"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setMessage("");
        try {
          const r = await fetch("/api/staff/schedule/online", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              entryId: lesson.id,
              version: lesson.version,
              url: String(f.get("url") ?? ""),
              series: f.get("series") === "on",
            }),
          });
          const body = await r.json().catch(() => ({}));
          if (!r.ok) {
            setMessage(
              r.status === 400
                ? "Нужна ссылка, начинающаяся с https://"
                : (body.error ?? "Не удалось сохранить ссылку."),
            );
            return;
          }
          setMessage(f.get("url") ? "Ссылка сохранена." : "Ссылка убрана.");
          router.refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        <span>
          <Icon name="video" /> Онлайн-занятие
        </span>
        <input
          name="url"
          type="url"
          inputMode="url"
          placeholder="https://… ссылка на вебинар"
          defaultValue={lesson.online ?? ""}
          maxLength={500}
        />
      </label>
      {lesson.semesterId && (
        <label className="check-row">
          <input type="checkbox" name="series" defaultChecked />
          Для всех пар этой серии
        </label>
      )}
      <button className="secondary" disabled={busy}>
        Сохранить ссылку
      </button>
      {message && (
        <p role="status" className="form-message">
          {message}
        </p>
      )}
    </form>
  );
}
