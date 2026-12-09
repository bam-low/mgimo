"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

async function post(url: string, body: unknown) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Error(
      r.status === 429
        ? "Слишком много попыток. Подождите немного и повторите."
        : data.error || "Не удалось выполнить действие. Попробуйте позже.",
    );
  return data;
}
function Message({ text, ok }: { text: string; ok?: boolean }) {
  if (!text) return null;
  return (
    <p className={`form-message ${ok ? "is-success" : "is-error"}`} role={ok ? "status" : "alert"}>
      {text}
    </p>
  );
}

/** Готовая ссылка: копировать или отправить. Показывается один раз. */
export function LinkResult({
  path,
  expiresAt,
  title = "Ссылка готова",
}: {
  path: string;
  expiresAt?: string;
  title?: string;
}) {
  const url = typeof window === "undefined" ? path : window.location.origin + path;
  const [copied, setCopied] = useState(false);
  return (
    <div className="link-result" role="status">
      <strong>{title}</strong>
      <input readOnly value={url} aria-label="Ссылка" onFocus={(e) => e.currentTarget.select()} />
      <div className="link-result-actions">
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Скопировано" : "Копировать"}
        </button>
        {typeof navigator !== "undefined" && "share" in navigator && (
          <button
            type="button"
            className="secondary"
            onClick={() => navigator.share({ url, title: "Кампус" }).catch(() => {})}
          >
            Отправить
          </button>
        )}
      </div>
      <small>
        Ссылка показывается один раз
        {expiresAt
          ? ` · действует до ${new Date(expiresAt).toLocaleDateString("ru-RU")}`
          : ""}
        .
      </small>
    </div>
  );
}

/* ---------- Публичные формы ---------- */

export function JoinForm({
  token,
  email,
  firstName,
  lastName,
}: {
  token: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  if (done)
    return (
      <section className="join-done" aria-live="polite">
        <h2>Аккаунт создан</h2>
        <p>
          Войдите с почтой <strong>{done}</strong> и паролем, который вы только что задали.
        </p>
        <Link className="button" href="/login">
          Войти
        </Link>
      </section>
    );
  return (
    <form
      className="space-y-5"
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
          const r = await post("/api/join", {
            token,
            lastName: f.get("lastName"),
            firstName: f.get("firstName"),
            email: email ?? f.get("email"),
            password: f.get("password"),
            consent: f.get("consent") === "on",
          });
          setDone(r.email);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-pair">
        <label>
          Фамилия
          <input name="lastName" required maxLength={80} defaultValue={lastName ?? ""} autoComplete="family-name" />
        </label>
        <label>
          Имя
          <input name="firstName" required maxLength={80} defaultValue={firstName ?? ""} autoComplete="given-name" />
        </label>
      </div>
      <label>
        Почта
        <input
          name="email"
          type="email"
          required
          maxLength={254}
          defaultValue={email ?? ""}
          readOnly={!!email}
          autoComplete="email"
        />
        {email && <small>Приглашение выписано на эту почту.</small>}
      </label>
      <label>
        Пароль
        <input
          name="password"
          type={show ? "text" : "password"}
          required
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
        />
        <small>Не короче 12 символов.</small>
      </label>
      <label>
        Пароль ещё раз
        <input
          name="password2"
          type={show ? "text" : "password"}
          required
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
        />
      </label>
      <label className="check-line">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
        Показать пароль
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
      <Message text={error} />
      <button disabled={busy}>{busy ? "Создаём аккаунт…" : "Создать аккаунт"}</button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null);
  if (done)
    return (
      <section className="join-done" aria-live="polite">
        <h2>Пароль изменён</h2>
        <p>
          Войдите с почтой <strong>{done}</strong> и новым паролем. На других устройствах вход
          завершён.
        </p>
        <Link className="button" href="/login">
          Войти
        </Link>
      </section>
    );
  return (
    <form
      className="space-y-5"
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
          const r = await post("/api/password-reset", { token, password: f.get("password") });
          setDone(r.email);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Новый пароль
        <input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" />
        <small>Не короче 12 символов.</small>
      </label>
      <label>
        Новый пароль ещё раз
        <input name="password2" type="password" required minLength={12} maxLength={128} autoComplete="new-password" />
      </label>
      <Message text={error} />
      <button disabled={busy}>{busy ? "Сохраняем…" : "Сохранить пароль"}</button>
    </form>
  );
}

/** Исправить своё ФИО (студент, преподаватель). */
export function RenameSelfForm({ firstName, lastName }: { firstName: string; lastName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState({ text: "", ok: false });
  if (!open)
    return (
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        Исправить ФИО
      </button>
    );
  return (
    <form
      className="rename-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        try {
          await post("/api/profile", { lastName: f.get("lastName"), firstName: f.get("firstName") });
          setMsg({ text: "Сохранено", ok: true });
          setOpen(false);
          router.refresh();
        } catch (err) {
          setMsg({ text: (err as Error).message, ok: false });
        }
      }}
    >
      <div className="form-pair">
        <label>
          Фамилия
          <input name="lastName" required maxLength={80} defaultValue={lastName} />
        </label>
        <label>
          Имя
          <input name="firstName" required maxLength={80} defaultValue={firstName} />
        </label>
      </div>
      <Message {...msg} />
      <div className="form-actions">
        <button>Сохранить</button>
        <button type="button" className="secondary" onClick={() => setOpen(false)}>
          Отмена
        </button>
      </div>
    </form>
  );
}

/* ---------- Деканат: страница «Доступ» ---------- */

type Created = { path: string; expiresAt: string };

export function GroupInviteForm({ groups }: { groups: { id: string; name: string }[] }) {
  const router = useRouter();
  const [result, setResult] = useState<Created | null>(null);
  const [error, setError] = useState("");
  return (
    <form
      className="access-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setError("");
        try {
          setResult(
            await post("/api/staff/access", {
              action: "GROUP_INVITE",
              groupId: f.get("groupId"),
              days: Number(f.get("days")),
              maxUses: Number(f.get("maxUses")),
            }),
          );
          router.refresh();
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <label>
        Группа
        <select name="groupId" required defaultValue="">
          <option value="" disabled>
            Выберите группу
          </option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <div className="form-pair">
        <label>
          Действует, дней
          <input name="days" type="number" min={1} max={30} defaultValue={14} required />
        </label>
        <label>
          Сколько человек
          <input name="maxUses" type="number" min={1} max={500} defaultValue={40} required />
        </label>
      </div>
      <Message text={error} />
      <button>Создать ссылку для группы</button>
      {result && <LinkResult {...result} title="Ссылка для группы" />}
    </form>
  );
}

/** Кнопка, которая создаёт ссылку и сразу показывает её. */
export function LinkButton({
  label,
  body,
  title,
  className = "secondary",
  confirmText,
}: {
  label: string;
  body: Record<string, unknown>;
  title?: string;
  className?: string;
  confirmText?: string;
}) {
  const router = useRouter();
  const [result, setResult] = useState<Created | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="link-button">
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={async () => {
          if (confirmText && !window.confirm(confirmText)) return;
          setBusy(true);
          setError("");
          try {
            const r = await post("/api/staff/access", body);
            if (r.path) setResult(r);
            router.refresh();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {label}
      </button>
      <Message text={error} />
      {result && <LinkResult {...result} title={title} />}
    </div>
  );
}

export function RenameForm({
  membershipId,
  firstName,
  lastName,
}: {
  membershipId: string;
  firstName: string;
  lastName: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="rename-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setError("");
        try {
          await post("/api/staff/access", {
            action: "RENAME",
            membershipId,
            lastName: f.get("lastName"),
            firstName: f.get("firstName"),
          });
          setSaved(true);
          router.refresh();
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <div className="form-pair">
        <label>
          Фамилия
          <input name="lastName" required maxLength={80} defaultValue={lastName} />
        </label>
        <label>
          Имя
          <input name="firstName" required maxLength={80} defaultValue={firstName} />
        </label>
      </div>
      <Message text={error} />
      {saved && <Message text="ФИО сохранено" ok />}
      <button className="secondary">Сохранить ФИО</button>
    </form>
  );
}

type PreviewRow = {
  line: number;
  lastName: string;
  firstName: string;
  email: string;
  group: string;
  errors: string[];
};
type ImportedRow = PreviewRow & { path: string; expiresAt: string };

function csvEscape(v: string) {
  const s = /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
  return /[;"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Импорт списка учащихся: файл или вставка из таблицы → проверка → личные ссылки. */
export function StudentImport() {
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [rows, setRows] = useState<PreviewRow[] | null>(null);
  const [done, setDone] = useState<ImportedRow[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const bad = rows?.filter((r) => r.errors.length).length ?? 0;
  const download = () => {
    if (!done) return;
    const origin = window.location.origin;
    const text =
      "﻿" +
      [
        "Фамилия;Имя;Почта;Группа;Ссылка;Действует до",
        ...done.map((r) =>
          [r.lastName, r.firstName, r.email, r.group, origin + r.path, new Date(r.expiresAt).toLocaleDateString("ru-RU")]
            .map(csvEscape)
            .join(";"),
        ),
      ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = "kampus-invites.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  if (done)
    return (
      <div className="import-done">
        <p className="form-message is-success" role="status">
          Создано приглашений: {done.length}. Скачайте таблицу со ссылками и разошлите их — повторно
          ссылки не показываются.
        </p>
        <div className="form-actions">
          <button type="button" onClick={download}>
            Скачать ссылки (CSV)
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setDone(null);
              setRows(null);
              setCsv("");
            }}
          >
            Новый список
          </button>
        </div>
      </div>
    );
  return (
    <div className="student-import">
      <p className="import-hint">
        Столбцы: <strong>Фамилия; Имя; Почта; Группа</strong>.{" "}
        <a href="/api/staff/access/template">Скачать шаблон</a>. Можно выбрать файл или вставить
        строки прямо из Excel.
      </p>
      <label className="file-pick">
        <span>Выбрать файл CSV</span>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 100_000) {
              setError("Файл больше 100 КБ.");
              return;
            }
            setCsv(await file.text());
            setRows(null);
          }}
        />
      </label>
      <label>
        Или вставьте список
        <textarea
          rows={5}
          value={csv}
          onChange={(e) => {
            // Строки, скопированные из Excel, приходят с табуляцией — превращаем в «;».
            setCsv(e.target.value.replaceAll("\t", ";"));
            setRows(null);
          }}
          placeholder={"Смирнова;Анна;anna@example.test;ИТ-101"}
        />
      </label>
      <Message text={error} />
      <div className="form-actions">
        <button
          type="button"
          disabled={!csv.trim() || busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              setRows((await post("/api/staff/access", { action: "IMPORT_PREVIEW", csv })).rows);
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Проверить
        </button>
        {rows && !bad && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                setDone((await post("/api/staff/access", { action: "IMPORT", csv, days: 14 })).links);
                router.refresh();
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Создать приглашения: {rows.length}
          </button>
        )}
      </div>
      {rows && (
        <div className="import-preview">
          <p>
            Строк: {rows.length}
            {bad ? ` · с ошибками: ${bad} — исправьте их в файле и проверьте снова` : " · ошибок нет"}
          </p>
          <ul>
            {rows.map((r) => (
              <li key={r.line} data-bad={r.errors.length ? "" : undefined}>
                <span className="import-line">{r.line}</span>
                <span>
                  <strong>
                    {r.lastName} {r.firstName}
                  </strong>
                  <small>
                    {r.email} · {r.group || "—"}
                  </small>
                  {r.errors.length > 0 && <em>Проверьте: {r.errors.join(", ")}</em>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
