"use client";
import { useState } from "react";
import Link from "next/link";
import { ORG_KINDS, TERMS } from "@/lib/terms";

export function SetupForm({ timezones }: { timezones: string[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null);
  if (done)
    return (
      <div className="join-done" role="status">
        <p>
          Организация создана. Войдите как <strong>{done}</strong> и откройте «Настройки», чтобы
          загрузить логотип и выбрать цвет.
        </p>
        <Link className="button" href="/login">
          Войти
        </Link>
      </div>
    );
  return (
    <form
      aria-label="Первый запуск"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (f.get("password") !== f.get("password2")) {
          setError("Пароли не совпадают.");
          return;
        }
        setBusy(true);
        setError("");
        try {
          const r = await fetch("/api/setup", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              setupToken: f.get("setupToken"),
              organization: f.get("organization"),
              kind: f.get("kind"),
              timezone: f.get("timezone"),
              lastName: f.get("lastName"),
              firstName: f.get("firstName"),
              email: String(f.get("email") ?? "").trim().toLowerCase(),
              password: f.get("password"),
              consent: f.get("consent") === "on",
            }),
          });
          const body = await r.json().catch(() => ({}));
          if (!r.ok)
            throw new Error(
              r.status === 400 ? "Проверьте поля формы." : (body.error ?? "Не удалось завершить установку."),
            );
          setDone(body.email);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Ключ установки
        <input name="setupToken" type="password" required autoComplete="off" />
        <small>Значение SETUP_TOKEN из файла окружения сервера.</small>
      </label>
      <label>
        Название организации
        <input name="organization" required minLength={2} maxLength={120} />
      </label>
      <label>
        Вид организации
        <select name="kind" defaultValue="UNIVERSITY">
          {ORG_KINDS.map((k) => (
            <option key={k} value={k}>
              {TERMS[k].kindLabel}
            </option>
          ))}
        </select>
      </label>
      <label>
        Часовой пояс
        <select name="timezone" defaultValue="Europe/Moscow">
          {timezones.map((z) => (
            <option key={z} value={z}>
              {z.replace(/^(Europe|Asia)\//, "")}
            </option>
          ))}
        </select>
      </label>
      <div className="form-pair">
        <label>
          Фамилия
          <input name="lastName" required maxLength={80} autoComplete="family-name" />
        </label>
        <label>
          Имя
          <input name="firstName" required maxLength={80} autoComplete="given-name" />
        </label>
      </div>
      <label>
        Почта администратора
        <input name="email" type="email" required maxLength={254} autoComplete="email" />
      </label>
      <label>
        Пароль
        <input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" />
        <small>Не короче 12 символов.</small>
      </label>
      <label>
        Пароль ещё раз
        <input name="password2" type="password" required minLength={12} maxLength={128} autoComplete="new-password" />
      </label>
      <label className="check-line">
        <input type="checkbox" name="consent" required />
        <span>
          Согласен на обработку персональных данных по{" "}
          <Link href="/privacy" target="_blank">
            политике конфиденциальности
          </Link>
        </span>
      </label>
      {error && (
        <p role="alert" className="form-message is-error">
          {error}
        </p>
      )}
      <button disabled={busy}>{busy ? "Создаём…" : "Создать организацию"}</button>
    </form>
  );
}
