"use client";
import { useState } from "react";
import { Icon } from "./ui-icon";

/** Подписка на расписание в календаре телефона. Ссылку видно один раз после выпуска. */
export function CalendarLink({ active }: { active: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [on, setOn] = useState(active);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function call(action: "RENEW" | "REVOKE") {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/profile/calendar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error ?? "Не получилось. Попробуйте ещё раз.");
      if (action === "RENEW") {
        setUrl(new URL(body.path, window.location.origin).href);
        setOn(true);
      } else {
        setUrl(null);
        setOn(false);
        setMessage("Подписка отключена: календарь перестанет получать пары.");
      }
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const webcal = url?.replace(/^https?:/, "webcal:");
  return (
    <section className="paper-card calendar-link" aria-labelledby="calendar-link-title">
      <h2 id="calendar-link-title">
        <Icon name="calendar" /> Расписание в календаре телефона
      </h2>
      <p>
        Пары появятся в Яндекс-, Google- или Apple-календаре и обновятся сами при переносе или
        отмене.
      </p>
      {url ? (
        <div className="calendar-url">
          <a className="button-link" href={webcal}>
            Добавить в календарь
          </a>
          <label>
            <span>Или вставьте ссылку в календарь вручную</span>
            <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <button
            type="button"
            className="secondary"
            onClick={async () => {
              await navigator.clipboard?.writeText(url);
              setMessage("Ссылка скопирована.");
            }}
          >
            Скопировать ссылку
          </button>
          <small>Ссылка личная: по ней видно ваше расписание. Не пересылайте её.</small>
        </div>
      ) : (
        <div className="calendar-actions">
          <button type="button" disabled={busy} onClick={() => call("RENEW")}>
            {on ? "Получить новую ссылку" : "Подключить календарь"}
          </button>
          {on && (
            <button type="button" className="secondary" disabled={busy} onClick={() => call("REVOKE")}>
              Отключить
            </button>
          )}
          {on && <small>Календарь уже подключён. Новая ссылка отключит старую.</small>}
        </div>
      )}
      {message && (
        <p role="status" className="form-message">
          {message}
        </p>
      )}
    </section>
  );
}
