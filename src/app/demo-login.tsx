"use client";
import { useState } from "react";
import { Icon, type IconName } from "./ui-icon";

const META: Record<string, { label: string; hint: string; icon: IconName }> = {
  student: { label: "Студент", hint: "Расписание, оценки, заявки", icon: "user" },
  teacher: { label: "Преподаватель", hint: "Пары и журнал групп", icon: "book" },
  staff: { label: "Сотрудник", hint: "Структура, расписание, доступы", icon: "structure" },
};

/** Демо-стенд: вход в одну из ролей без ввода пароля. */
export function DemoLogin({ roles }: { roles: string[] }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  return (
    <section className="demo-login" aria-labelledby="demo-login-title">
      <h2 id="demo-login-title">Посмотреть демо</h2>
      <p>Войдите в нужную роль одной кнопкой — данные вымышленные.</p>
      <div className="demo-login-grid">
        {roles.map((r) => (
          <button
            key={r}
            type="button"
            className="demo-role"
            disabled={!!busy}
            onClick={async () => {
              setBusy(r);
              setError("");
              try {
                const res = await fetch("/api/demo-login", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ role: r }),
                });
                const body = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(body.error ?? "Вход не удался.");
                window.location.assign(body.home);
              } catch (e) {
                setError((e as Error).message);
                setBusy("");
              }
            }}
          >
            <Icon name={META[r].icon} />
            <span>
              <strong>{busy === r ? "Входим…" : META[r].label}</strong>
              <small>{META[r].hint}</small>
            </span>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="form-message is-error">
          {error}
        </p>
      )}
    </section>
  );
}
