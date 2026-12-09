"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_BRAND,
  MODULES,
  MODULE_KEYS,
  ORG_KINDS,
  TERMS,
  brandPalette,
  validBrandColor,
  type ModuleKey,
  type OrgKind,
} from "@/lib/terms";

type Initial = {
  version: number;
  name: string;
  tagline: string;
  kind: string;
  timezone: string;
  brandColor: string;
  logo: string | null;
  modules: Record<ModuleKey, boolean>;
};

const SWATCHES = ["#8a3b52", "#1f5c99", "#2f6b4f", "#5b3f8c", "#a1401c", "#334155"];
const zoneLabel = (z: string) => z.replace("Europe/", "").replace("Asia/", "").replace("_", " ");

/** Применить цвет к странице сразу: сотрудник видит результат до сохранения. */
function preview(hex: string) {
  const p = brandPalette(hex);
  const root = document.documentElement.style;
  root.setProperty("--brand", p.brand);
  root.setProperty("--brand-h", p.strong);
  root.setProperty("--soft", p.soft);
  root.setProperty("--rose", p.soft);
}

export function OrgSettingsForm({ initial, timezones }: { initial: Initial; timezones: string[] }) {
  const router = useRouter();
  const [version, setVersion] = useState(initial.version);
  const [kind, setKind] = useState<OrgKind>(initial.kind as OrgKind);
  const [color, setColor] = useState(initial.brandColor || DEFAULT_BRAND);
  const [modules, setModules] = useState(initial.modules);
  const [logo, setLogo] = useState<{ preview: string | null; data?: string | null }>({
    preview: initial.logo,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const colorOk = validBrandColor(color);

  useEffect(() => {
    if (colorOk) preview(color);
  }, [color, colorOk]);
  // Уход со страницы без сохранения: вернуть цвет из базы.
  useEffect(
    () => () => {
      for (const v of ["--brand", "--brand-h", "--soft", "--rose"])
        document.documentElement.style.removeProperty(v);
    },
    [],
  );

  const t = TERMS[kind];
  return (
    <form
      className="org-settings"
      aria-label="Настройки организации"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!colorOk) {
          setMessage({ text: "Выберите цвет темнее: белый текст на нём должен читаться.", error: true });
          return;
        }
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setMessage(null);
        try {
          const r = await fetch("/api/staff/settings", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              version,
              name: String(f.get("name") ?? ""),
              tagline: String(f.get("tagline") ?? ""),
              kind,
              timezone: String(f.get("timezone") ?? ""),
              brandColor: color.toLowerCase() === DEFAULT_BRAND ? "" : color,
              modules,
              ...(logo.data !== undefined ? { logo: logo.data } : {}),
            }),
          });
          const body = await r.json().catch(() => ({}));
          if (!r.ok) {
            setMessage({
              text:
                r.status === 400
                  ? "Проверьте поля: название от 2 символов, подпись до 60."
                  : (body.error ?? "Не удалось сохранить настройки."),
              error: true,
            });
            return;
          }
          setVersion(body.version);
          setLogo({ preview: body.logo });
          setMessage({ text: "Настройки сохранены. Их уже видят все пользователи." });
          router.refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      <section className="settings-card" aria-labelledby="org-identity">
        <h2 id="org-identity">Название и логотип</h2>
        <label>
          <span>Название организации</span>
          <input name="name" defaultValue={initial.name} required minLength={2} maxLength={120} />
        </label>
        <label>
          <span>Подпись под логотипом</span>
          <input
            name="tagline"
            defaultValue={initial.tagline}
            maxLength={60}
            placeholder={t.tagline}
          />
          <small>Пусто — «{t.tagline}».</small>
        </label>
        <div className="logo-field">
          <div className="logo-preview" aria-hidden="true">
            {logo.preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- предпросмотр выбранного файла
              <img src={logo.preview} alt="" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- static brand SVG
              <img src="/brand/campus-logo.svg" alt="" />
            )}
          </div>
          <div>
            <label className="file-button">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  if (!file) return;
                  if (file.size > 200 * 1024) {
                    setMessage({ text: "Логотип должен быть не больше 200 КБ.", error: true });
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    const url = String(reader.result);
                    setLogo({ preview: url, data: url.slice(url.indexOf(",") + 1) });
                  };
                  reader.readAsDataURL(file);
                }}
              />
              Загрузить логотип
            </label>
            {logo.preview && (
              <button type="button" className="text-button" onClick={() => setLogo({ preview: null, data: null })}>
                Вернуть логотип «Кампуса»
              </button>
            )}
            <small>PNG, JPEG или WebP до 200 КБ, лучше горизонтальный, высотой от 76 px.</small>
          </div>
        </div>
      </section>

      <section className="settings-card" aria-labelledby="org-color">
        <h2 id="org-color">Фирменный цвет</h2>
        <p className="settings-hint">Кнопки, активные пункты меню и акценты. Изменение видно сразу.</p>
        <div className="swatches" role="radiogroup" aria-label="Готовые цвета">
          {SWATCHES.map((s) => (
            <button
              type="button"
              key={s}
              role="radio"
              aria-checked={color.toLowerCase() === s}
              aria-label={`Цвет ${s}`}
              className="swatch"
              style={{ background: s }}
              onClick={() => setColor(s)}
            />
          ))}
          <label className="swatch swatch-custom" aria-label="Свой цвет">
            <input type="color" value={colorOk ? color : DEFAULT_BRAND} onChange={(e) => setColor(e.target.value)} />
          </label>
        </div>
        <label className="color-text">
          <span>Код цвета</span>
          <input
            value={color}
            onChange={(e) => setColor(e.target.value.trim())}
            pattern="#[0-9a-fA-F]{6}"
            aria-invalid={!colorOk}
          />
        </label>
        {!colorOk && (
          <p className="form-message is-error" role="status">
            Цвет слишком светлый или код неверный: нужен #RRGGBB, на котором читается белый текст.
          </p>
        )}
        <div className="brand-sample" aria-hidden="true">
          <span className="sample-button">Кнопка</span>
          <span className="sample-chip">Сейчас</span>
        </div>
      </section>

      <section className="settings-card" aria-labelledby="org-kind">
        <h2 id="org-kind">Вид организации</h2>
        <p className="settings-hint">Меняет слова в интерфейсе. Данные и права не меняются.</p>
        <div className="kind-options">
          {ORG_KINDS.map((k) => (
            <label key={k} className={`kind-option ${kind === k ? "is-active" : ""}`}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
              <strong>{TERMS[k].kindLabel}</strong>
              <small>
                {TERMS[k].faculty} · {TERMS[k].program} · {TERMS[k].group}, {TERMS[k].semester.toLowerCase()},{" "}
                {TERMS[k].office.toLowerCase()}
              </small>
            </label>
          ))}
        </div>
        <label>
          <span>Часовой пояс</span>
          <select name="timezone" defaultValue={initial.timezone}>
            {timezones.map((z) => (
              <option key={z} value={z}>
                {zoneLabel(z)}
              </option>
            ))}
          </select>
          <small>Время всех пар и сроков показывается в этом поясе.</small>
        </label>
      </section>

      <section className="settings-card" aria-labelledby="org-modules">
        <h2 id="org-modules">Разделы</h2>
        <p className="settings-hint">
          Выключенный раздел пропадает из меню и закрывается на сервере. Расписание, журнал и оценки
          работают всегда.
        </p>
        <ul className="module-toggles">
          {MODULE_KEYS.map((k) => (
            <li key={k}>
              <label className="switch-row">
                <span>{k === "session" ? `${t.session} и экзамены` : MODULES[k]}</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={modules[k]}
                  onChange={(e) => setModules({ ...modules, [k]: e.target.checked })}
                />
              </label>
            </li>
          ))}
        </ul>
      </section>

      <div className="settings-actions">
        <button className="primary" disabled={busy}>
          {busy ? "Сохраняем…" : "Сохранить настройки"}
        </button>
        {message && (
          <p role="status" className={message.error ? "form-message is-error" : "form-message"}>
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
