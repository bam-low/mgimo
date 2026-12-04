"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ATTENDANCE,
  attendanceLabel,
  attendanceMark,
  journalPermission,
  type AttendanceStatus,
  type Permission,
} from "@/lib/journal-rules";

type Scope = {
  groups: { id: string; name: string; active: boolean }[];
  subjects: { id: string; name: string }[];
  pairs: { groupId: string; subjectId: string }[] | null;
};
type Lesson = {
  id: string;
  day: string;
  time: string;
  startsAt: string;
  room: string | null;
  future: boolean;
  marked: boolean;
  attendance: Permission;
};
type Grade = {
  id: string;
  entryId: string;
  membershipId: string;
  slot: number;
  mark: number | null;
  credit: string | null;
  comment: string | null;
  version: number;
  own: boolean;
};
type Journal = {
  role: "STAFF" | "TEACHER";
  group: { id: string; name: string; active: boolean };
  subject: { id: string; name: string };
  period: { from: string; to: string };
  today: string;
  lessons: Lesson[];
  students: { membershipId: string; name: string; active: boolean; lessons: string[] }[];
  attendance: { entryId: string; membershipId: string; status: AttendanceStatus; version: number }[];
  grades: Grade[];
  other: { membershipId: string; label: string; day: string }[];
  totals: {
    membershipId: string;
    average: number | null;
    absent: number;
    excused: number;
    late: number;
  }[];
};
type Change = Record<string, unknown> & { type: string };
type Cell = { entryId: string; membershipId: string };

const MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const monthBounds = (day: string) => {
  const [y, m] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, "0")}` };
};
const shiftMonth = (from: string, n: number) => {
  const [y, m] = from.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return monthBounds(d.toISOString().slice(0, 10));
};
const short = (day: string) => {
  const d = new Date(day + "T12:00:00Z");
  return `${WEEKDAYS[d.getUTCDay()]} ${day.slice(8, 10)}.${day.slice(5, 7)}`;
};
const uuid = () => crypto.randomUUID();

export function JournalView({
  scope,
  basePath,
  initial,
}: {
  scope: Scope;
  basePath: string;
  initial: { groupId?: string; subjectId?: string; from?: string; to?: string; entry?: string };
}) {
  const router = useRouter();
  const [groupId, setGroupId] = useState(initial.groupId ?? "");
  const [subjectId, setSubjectId] = useState(initial.subjectId ?? "");
  const [period, setPeriod] = useState(() =>
    initial.from && initial.to
      ? { from: initial.from, to: initial.to }
      : monthBounds(new Date().toISOString().slice(0, 10)),
  );
  const [data, setData] = useState<Journal | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"grid" | "lessons">("grid");
  const [lessonId, setLessonId] = useState<string | null>(initial.entry ?? null);
  const [editor, setEditor] = useState<Cell | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initial.entry || window.matchMedia("(max-width: 767px)").matches) setMode("lessons");
  }, [initial.entry]);

  const subjects = useMemo(
    () =>
      scope.pairs && groupId
        ? scope.subjects.filter((s) => scope.pairs!.some((p) => p.groupId === groupId && p.subjectId === s.id))
        : scope.subjects,
    [scope, groupId],
  );

  const load = useCallback(async () => {
    if (!groupId || !subjectId) {
      setData(null);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const q = new URLSearchParams({ groupId, subjectId, from: period.from, to: period.to });
      const r = await fetch("/api/journal?" + q, { cache: "no-store" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(body.error || "Не удалось открыть журнал.");
      setData(body);
    } catch (e) {
      setData(null);
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [groupId, subjectId, period]);

  useEffect(() => {
    void load();
    const q = new URLSearchParams();
    if (groupId) q.set("groupId", groupId);
    if (subjectId) q.set("subjectId", subjectId);
    q.set("from", period.from);
    q.set("to", period.to);
    router.replace(`${basePath}?${q}`, { scroll: false });
  }, [load, groupId, subjectId, period, basePath, router]);

  const save = useCallback(
    async (changes: Change[]) => {
      if (!changes.length) return true;
      setSaving(true);
      setNote("Сохраняется…");
      setError("");
      try {
        const r = await fetch("/api/journal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ groupId, subjectId, changes }),
        });
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(body.error || "Не удалось сохранить.");
        setNote("Сохранено");
        await load();
        return true;
      } catch (e) {
        setNote("");
        setError((e as Error).message);
        await load();
        return false;
      } finally {
        setSaving(false);
      }
    },
    [groupId, subjectId, load],
  );

  const att = (c: Cell) =>
    data?.attendance.find((x) => x.entryId === c.entryId && x.membershipId === c.membershipId);
  const gradesOf = (c: Cell) =>
    data?.grades.filter((g) => g.entryId === c.entryId && g.membershipId === c.membershipId) ?? [];
  const lessonOf = (id: string) => data?.lessons.find((l) => l.id === id);
  const editPermission = (l: Lesson, g: Grade) =>
    journalPermission({
      role: data!.role,
      kind: "GRADE_EDIT",
      lessonStart: Date.parse(l.startsAt),
      now: Date.now(),
      sameDay: l.day === data!.today,
      sameAuthor: g.own,
    });

  /** Быстрая отметка: если нужна причина или окно закрыто — открываем карточку ячейки. */
  const quickAttendance = (c: Cell, status: AttendanceStatus) => {
    const l = lessonOf(c.entryId)!;
    if (l.attendance === "future" || l.attendance === "closed") {
      setError(l.attendance === "future" ? "Будущие занятия отмечать нельзя." : "Прошло больше 7 дней — исправить может только деканат.");
      return;
    }
    if (l.attendance === "reason") return setEditor(c);
    const old = att(c);
    if (old?.status === status) return;
    void save([{ type: "ATTENDANCE", ...c, status, expectedVersion: old?.version ?? null }]);
  };
  const quickMark = (c: Cell, mark: number) => {
    const l = lessonOf(c.entryId)!;
    const gs = gradesOf(c);
    const same = gs.find((g) => g.slot < 3 && g.mark === mark);
    if (same) {
      if (editPermission(l, same) !== "ok") return setEditor(c);
      void save([{ type: "VOID", gradeId: same.id, expectedVersion: same.version }]);
      return;
    }
    if (l.attendance !== "ok") return setEditor(c);
    const free = [1, 2].find((s) => !gs.some((g) => g.slot === s));
    if (!free) return setEditor(c);
    void save([{ type: "MARK", ...c, slot: free, mark, gradeId: uuid(), expectedVersion: null }]);
  };
  const allPresent = (l: Lesson) => {
    if (!data) return;
    const changes = data.students
      .filter((s) => s.active && s.lessons.includes(l.id) && !att({ entryId: l.id, membershipId: s.membershipId }))
      .map((s) => ({ type: "ATTENDANCE", entryId: l.id, membershipId: s.membershipId, status: "PRESENT", expectedVersion: null }));
    if (changes.length) void save(changes.slice(0, 50));
  };

  const exportHref = data
    ? "/api/journal/export?" + new URLSearchParams({ groupId, subjectId, from: period.from, to: period.to })
    : "#";
  const monthLabel = (() => {
    const [y, m] = period.from.split("-").map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  })();

  return (
    <div className="journal" data-mode={mode}>
      <div className="journal-filters">
        <label>
          Группа
          <select
            value={groupId}
            onChange={(e) => {
              setGroupId(e.target.value);
              setLessonId(null);
              if (scope.pairs && !scope.pairs.some((p) => p.groupId === e.target.value && p.subjectId === subjectId))
                setSubjectId("");
            }}
          >
            <option value="">Выберите группу</option>
            {scope.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
                {g.active ? "" : " (архив)"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Дисциплина
          <select
            value={subjectId}
            onChange={(e) => {
              setSubjectId(e.target.value);
              setLessonId(null);
            }}
          >
            <option value="">Выберите дисциплину</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <div className="journal-month" role="group" aria-label="Месяц">
          <button type="button" className="secondary" aria-label="Предыдущий месяц" onClick={() => setPeriod(shiftMonth(period.from, -1))}>
            ‹
          </button>
          <span>{monthLabel}</span>
          <button type="button" className="secondary" aria-label="Следующий месяц" onClick={() => setPeriod(shiftMonth(period.from, 1))}>
            ›
          </button>
        </div>
      </div>

      {data && (
        <div className="journal-toolbar">
          <div className="segmented" aria-label="Вид журнала">
            <button type="button" aria-pressed={mode === "lessons"} onClick={() => setMode("lessons")}>
              По занятиям
            </button>
            <button type="button" aria-pressed={mode === "grid"} onClick={() => setMode("grid")}>
              Таблица
            </button>
          </div>
          <span className="journal-status" role="status" aria-live="polite">
            {saving ? "Сохраняется…" : note}
          </span>
          <span className="journal-export">
            <a href={exportHref}>CSV</a>
            <button type="button" className="secondary" onClick={() => window.print()}>
              Печать
            </button>
          </span>
        </div>
      )}

      {error && (
        <p className="form-message is-error" role="alert">
          {error}
        </p>
      )}
      {!groupId || !subjectId ? (
        <p className="journal-empty">Выберите группу и дисциплину — откроется журнал за месяц.</p>
      ) : loading && !data ? (
        <p className="journal-empty">Открываем журнал…</p>
      ) : data && data.lessons.length === 0 ? (
        <p className="journal-empty">
          В {monthLabel} у группы нет занятий по этой дисциплине. Журнал строится по расписанию семестра.
        </p>
      ) : data && mode === "grid" ? (
        <JournalGrid
          data={data}
          att={att}
          gradesOf={gradesOf}
          onOpen={setEditor}
          onAttendance={quickAttendance}
          onMark={quickMark}
          onVoidLast={(c) => {
            const l = lessonOf(c.entryId)!;
            const last = gradesOf(c).filter((g) => g.slot < 3).sort((p, q) => q.slot - p.slot)[0];
            if (!last) return;
            if (editPermission(l, last) !== "ok") return setEditor(c);
            void save([{ type: "VOID", gradeId: last.id, expectedVersion: last.version }]);
          }}
        />
      ) : data ? (
        <LessonMode
          data={data}
          lessonId={lessonId}
          setLessonId={setLessonId}
          att={att}
          gradesOf={gradesOf}
          onAttendance={quickAttendance}
          onMark={quickMark}
          onAllPresent={allPresent}
          onOpen={setEditor}
          saving={saving}
        />
      ) : null}

      {editor && data && (
        <CellEditor
          key={editor.entryId + editor.membershipId}
          data={data}
          cell={editor}
          lesson={lessonOf(editor.entryId)!}
          current={att(editor)}
          grades={gradesOf(editor)}
          editPermission={editPermission}
          onClose={() => setEditor(null)}
          onSave={async (changes) => {
            if (await save(changes)) setEditor(null);
          }}
        />
      )}
    </div>
  );
}

function CellContent({ status, grades }: { status?: AttendanceStatus; grades: Grade[] }) {
  return (
    <>
      {status && (
        <span className="j-att" data-status={status}>
          {attendanceMark[status]}
        </span>
      )}
      {grades
        .sort((p, q) => p.slot - q.slot)
        .map((g) => (
          <span key={g.id} className="j-mark" data-kind={g.slot === 3 ? "credit" : "mark"} data-value={g.mark ?? g.credit ?? ""}>
            {g.slot === 3 ? (g.credit === "PASSED" ? "з" : "нз") : g.mark}
          </span>
        ))}
    </>
  );
}

function JournalGrid({
  data,
  att,
  gradesOf,
  onOpen,
  onAttendance,
  onMark,
  onVoidLast,
}: {
  data: Journal;
  att: (c: Cell) => { status: AttendanceStatus } | undefined;
  gradesOf: (c: Cell) => Grade[];
  onOpen: (c: Cell) => void;
  onAttendance: (c: Cell, s: AttendanceStatus) => void;
  onMark: (c: Cell, m: number) => void;
  onVoidLast: (c: Cell) => void;
}) {
  const ref = useRef<HTMLTableElement>(null);
  const [focus, setFocus] = useState({ r: 0, c: 0 });
  const rows = data.students.length,
    cols = data.lessons.length;
  const move = (r: number, c: number) => {
    const next = { r: Math.max(0, Math.min(rows - 1, r)), c: Math.max(0, Math.min(cols - 1, c)) };
    setFocus(next);
    ref.current?.querySelector<HTMLElement>(`[data-cell="${next.r}:${next.c}"]`)?.focus();
  };
  const keys: Record<string, AttendanceStatus> = {
    "+": "PRESENT", "=": "PRESENT", н: "ABSENT", y: "ABSENT", п: "EXCUSED", g: "EXCUSED", о: "LATE", j: "LATE",
  };
  const codes: Record<string, AttendanceStatus> = {
    Equal: "PRESENT", NumpadAdd: "PRESENT", KeyY: "ABSENT", KeyG: "EXCUSED", KeyJ: "LATE",
  };
  return (
    <div className="journal-scroll">
      <table className="journal-grid" ref={ref} role="grid" aria-label={`Журнал: ${data.group.name}, ${data.subject.name}`}>
        <thead>
          <tr>
            <th scope="col" className="j-name">Студент</th>
            {data.lessons.map((l) => (
              <th scope="col" key={l.id} data-future={l.future ? "" : undefined} data-today={l.day === data.today ? "" : undefined}>
                <span>{short(l.day)}</span>
                <small>{l.time}</small>
                {!l.future && !l.marked && <em>не отмечено</em>}
              </th>
            ))}
            <th scope="col" className="j-total">Ср.</th>
            <th scope="col" className="j-total">Н</th>
            <th scope="col" className="j-total">П</th>
            <th scope="col" className="j-total">О</th>
            <th scope="col" className="j-other">Прочие</th>
          </tr>
        </thead>
        <tbody>
          {data.students.map((s, r) => {
            const t = data.totals.find((x) => x.membershipId === s.membershipId);
            return (
              <tr key={s.membershipId} data-inactive={s.active ? undefined : ""}>
                <th scope="row" className="j-name">
                  {s.name}
                  {!s.active && <small>не в группе</small>}
                </th>
                {data.lessons.map((l, c) => {
                  const cell = { entryId: l.id, membershipId: s.membershipId };
                  const open = s.lessons.includes(l.id) && s.active && !l.future;
                  if (!s.lessons.includes(l.id)) return <td key={l.id} className="j-off">—</td>;
                  return (
                    <td key={l.id}>
                      <button
                        type="button"
                        className="j-cell"
                        data-cell={`${r}:${c}`}
                        tabIndex={focus.r === r && focus.c === c ? 0 : -1}
                        disabled={!open}
                        aria-label={`${s.name}, ${short(l.day)} ${l.time}`}
                        onFocus={() => setFocus({ r, c })}
                        onClick={() => onOpen(cell)}
                        onKeyDown={(e) => {
                          const k = e.key.toLowerCase();
                          if (e.key === "ArrowRight") move(r, c + 1);
                          else if (e.key === "ArrowLeft") move(r, c - 1);
                          else if (e.key === "ArrowDown") move(r + 1, c);
                          else if (e.key === "ArrowUp") move(r - 1, c);
                          else if (e.key === "Home") move(r, 0);
                          else if (e.key === "End") move(r, cols - 1);
                          else if (/^[2-5]$/.test(e.key)) {
                            onMark(cell, Number(e.key));
                            move(r + 1, c);
                          } else if (keys[k] || codes[e.code]) {
                            onAttendance(cell, keys[k] ?? codes[e.code]);
                            move(r + 1, c);
                          } else if (e.key === "Delete" || e.key === "Backspace") onVoidLast(cell);
                          else return;
                          e.preventDefault();
                        }}
                      >
                        <CellContent status={att(cell)?.status} grades={gradesOf(cell)} />
                      </button>
                    </td>
                  );
                })}
                <td className="j-total">{t?.average == null ? "" : t.average.toFixed(1).replace(".", ",")}</td>
                <td className="j-total">{t?.absent || ""}</td>
                <td className="j-total">{t?.excused || ""}</td>
                <td className="j-total">{t?.late || ""}</td>
                <td className="j-other">
                  {data.other
                    .filter((o) => o.membershipId === s.membershipId)
                    .map((o) => o.label)
                    .join(" ")}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="journal-keys">
        Клавиши: стрелки — переход, <kbd>2</kbd>–<kbd>5</kbd> — оценка, <kbd>+</kbd> был, <kbd>Н</kbd> пропуск,{" "}
        <kbd>П</kbd> уважительная, <kbd>О</kbd> опоздание, <kbd>Enter</kbd> — карточка, <kbd>Delete</kbd> — убрать оценку.
      </p>
    </div>
  );
}

function LessonMode({
  data,
  lessonId,
  setLessonId,
  att,
  gradesOf,
  onAttendance,
  onMark,
  onAllPresent,
  onOpen,
  saving,
}: {
  data: Journal;
  lessonId: string | null;
  setLessonId: (id: string | null) => void;
  att: (c: Cell) => { status: AttendanceStatus } | undefined;
  gradesOf: (c: Cell) => Grade[];
  onAttendance: (c: Cell, s: AttendanceStatus) => void;
  onMark: (c: Cell, m: number) => void;
  onAllPresent: (l: Lesson) => void;
  onOpen: (c: Cell) => void;
  saving: boolean;
}) {
  const index = data.lessons.findIndex((l) => l.id === lessonId);
  const lesson = index >= 0 ? data.lessons[index] : null;
  if (!lesson) {
    const past = data.lessons.filter((l) => !l.future).reverse();
    const ahead = data.lessons.filter((l) => l.future);
    const item = (l: Lesson) => {
      const marks = data.attendance.filter((x) => x.entryId === l.id);
      const absent = marks.filter((x) => x.status === "ABSENT").length;
      const late = marks.filter((x) => x.status === "LATE").length;
      return (
        <li key={l.id}>
          <button type="button" className="j-lesson" onClick={() => setLessonId(l.id)} data-future={l.future ? "" : undefined}>
            <span>
              <strong>
                {l.day === data.today ? "Сегодня" : short(l.day)} · {l.time}
              </strong>
              <small>{l.room ?? ""}</small>
            </span>
            <em data-state={l.future ? "future" : l.marked ? "marked" : "empty"}>
              {l.future ? "впереди" : l.marked ? `отмечено${absent ? ` · Н ${absent}` : ""}${late ? ` · О ${late}` : ""}` : "не отмечено"}
            </em>
          </button>
        </li>
      );
    };
    return (
      <div className="j-lessons">
        <ul>{past.map(item)}</ul>
        {ahead.length > 0 && (
          <>
            <h3>Впереди</h3>
            <ul>{ahead.map(item)}</ul>
          </>
        )}
      </div>
    );
  }
  const students = data.students.filter((s) => s.lessons.includes(lesson.id));
  const closed = lesson.attendance === "future" || lesson.attendance === "closed";
  return (
    <section className="j-lesson-screen" aria-label={`Занятие ${short(lesson.day)} ${lesson.time}`}>
      <header>
        <button type="button" className="secondary" onClick={() => setLessonId(null)}>
          ← Все занятия
        </button>
        <div className="j-lesson-nav">
          <button type="button" className="secondary" aria-label="Предыдущее занятие" disabled={index <= 0} onClick={() => setLessonId(data.lessons[index - 1].id)}>
            ‹
          </button>
          <strong>
            {lesson.day === data.today ? "Сегодня" : short(lesson.day)} · {lesson.time}
          </strong>
          <button type="button" className="secondary" aria-label="Следующее занятие" disabled={index >= data.lessons.length - 1} onClick={() => setLessonId(data.lessons[index + 1].id)}>
            ›
          </button>
        </div>
      </header>
      {lesson.attendance === "future" && <p className="journal-empty">Занятие ещё не началось — отмечать можно после начала.</p>}
      {lesson.attendance === "closed" && <p className="journal-empty">Прошло больше 7 дней — исправить может только деканат.</p>}
      {lesson.attendance === "reason" && <p className="journal-note">Прошло больше 7 дней: для каждого изменения нужна причина.</p>}
      {lesson.attendance === "ok" && (
        <button type="button" className="j-all" disabled={saving} onClick={() => onAllPresent(lesson)}>
          Все присутствуют
        </button>
      )}
      <ul className="j-students">
        {students.map((s) => {
          const cell = { entryId: lesson.id, membershipId: s.membershipId };
          const status = att(cell)?.status;
          const gs = gradesOf(cell);
          const disabled = closed || !s.active || saving;
          return (
            <li key={s.membershipId} data-inactive={s.active ? undefined : ""}>
              <div className="j-student-head">
                <strong>{s.name}</strong>
                <span className="j-student-marks">
                  <CellContent grades={gs} />
                </span>
                <button type="button" className="j-more" aria-label={`Подробнее: ${s.name}`} disabled={closed || !s.active} onClick={() => onOpen(cell)}>
                  ⋯
                </button>
              </div>
              <div className="j-att-row" role="group" aria-label="Посещаемость">
                {ATTENDANCE.map((a) => (
                  <button key={a} type="button" aria-pressed={status === a} data-status={a} disabled={disabled} onClick={() => onAttendance(cell, a)} title={attendanceLabel[a]}>
                    {attendanceMark[a]}
                  </button>
                ))}
              </div>
              <div className="j-mark-row" role="group" aria-label="Оценка">
                {[2, 3, 4, 5].map((m) => (
                  <button key={m} type="button" aria-pressed={gs.some((g) => g.slot < 3 && g.mark === m)} disabled={disabled} onClick={() => onMark(cell, m)}>
                    {m}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function CellEditor({
  data,
  cell,
  lesson,
  current,
  grades,
  editPermission,
  onClose,
  onSave,
}: {
  data: Journal;
  cell: Cell;
  lesson: Lesson;
  current?: { status: AttendanceStatus; version: number };
  grades: Grade[];
  editPermission: (l: Lesson, g: Grade) => Permission;
  onClose: () => void;
  onSave: (changes: Change[]) => void;
}) {
  const student = data.students.find((s) => s.membershipId === cell.membershipId)!;
  const slot = (n: number) => grades.find((g) => g.slot === n);
  const [status, setStatus] = useState<AttendanceStatus | undefined>(current?.status);
  const [m1, setM1] = useState<number | null>(slot(1)?.mark ?? null);
  const [m2, setM2] = useState<number | null>(slot(2)?.mark ?? null);
  const [credit, setCredit] = useState<string | null>(slot(3)?.credit ?? null);
  const [comment, setComment] = useState(slot(3)?.comment ?? "");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const changes = (): { list: Change[]; needReason: boolean; blocked: boolean } => {
    const list: Change[] = [];
    let needReason = false,
      blocked = false;
    const need = (p: Permission) => {
      if (p === "reason") needReason = true;
      if (p === "closed" || p === "future") blocked = true;
    };
    if (status && status !== current?.status) {
      need(lesson.attendance);
      list.push({ type: "ATTENDANCE", ...cell, status, expectedVersion: current?.version ?? null });
    }
    const markChange = (n: 1 | 2, value: number | null) => {
      const old = slot(n);
      if ((old?.mark ?? null) === value) return;
      if (old) need(editPermission(lesson, old));
      else need(lesson.attendance);
      if (value === null && old) list.push({ type: "VOID", gradeId: old.id, expectedVersion: old.version });
      else if (value !== null)
        list.push({ type: "MARK", ...cell, slot: n, mark: value, gradeId: uuid(), expectedVersion: old?.version ?? null });
    };
    markChange(1, m1);
    markChange(2, m2);
    const old3 = slot(3);
    if ((old3?.credit ?? null) !== credit || (credit && (old3?.comment ?? "") !== comment.trim())) {
      if (old3) need(editPermission(lesson, old3));
      else need(lesson.attendance);
      if (!credit && old3) list.push({ type: "VOID", gradeId: old3.id, expectedVersion: old3.version });
      else if (credit)
        list.push({ type: "CREDIT", ...cell, credit, comment: comment.trim(), gradeId: uuid(), expectedVersion: old3?.version ?? null });
    }
    if (needReason) for (const c of list) c.reason = reason.trim();
    return { list, needReason, blocked };
  };
  const preview = changes();
  const chips = (value: number | null, set: (v: number | null) => void, label: string) => (
    <div className="j-chips" role="group" aria-label={label}>
      {[2, 3, 4, 5].map((m) => (
        <button key={m} type="button" aria-pressed={value === m} onClick={() => set(value === m ? null : m)}>
          {m}
        </button>
      ))}
    </div>
  );
  return (
    <div className="j-sheet-backdrop" onClick={onClose}>
      <div className="j-sheet" role="dialog" aria-modal="true" aria-label={`${student.name}, ${short(lesson.day)}`} onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <strong>{student.name}</strong>
            <small>
              {data.subject.name} · {short(lesson.day)} {lesson.time}
            </small>
          </div>
          <button type="button" className="secondary" onClick={onClose} aria-label="Закрыть">
            ✕
          </button>
        </header>
        <fieldset>
          <legend>Посещаемость</legend>
          <div className="j-chips j-att-chips">
            {ATTENDANCE.map((a) => (
              <button key={a} type="button" data-status={a} aria-pressed={status === a} onClick={() => setStatus(a)}>
                {attendanceMark[a]} <small>{attendanceLabel[a]}</small>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Оценки за занятие</legend>
          {chips(m1, setM1, "Первая оценка")}
          {chips(m2, setM2, "Вторая оценка")}
        </fieldset>
        <fieldset>
          <legend>Зачёт за занятие</legend>
          <div className="j-chips">
            <button type="button" aria-pressed={credit === "PASSED"} onClick={() => setCredit(credit === "PASSED" ? null : "PASSED")}>
              Зачтено
            </button>
            <button type="button" aria-pressed={credit === "FAILED"} onClick={() => setCredit(credit === "FAILED" ? null : "FAILED")}>
              Не зачтено
            </button>
          </div>
          {credit && (
            <label>
              За что
              <input value={comment} maxLength={300} onChange={(e) => setComment(e.target.value)} placeholder="Например: доклад" />
            </label>
          )}
        </fieldset>
        {preview.needReason && (
          <label>
            Причина исправления
            <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Например: справка от врача" />
          </label>
        )}
        {problem && (
          <p className="form-message is-error" role="alert">
            {problem}
          </p>
        )}
        <div className="form-actions">
          <button
            type="button"
            disabled={!preview.list.length}
            onClick={() => {
              if (preview.blocked) return setProblem("Это занятие закрыто для изменений.");
              if (preview.needReason && !reason.trim()) return setProblem("Укажите причину исправления.");
              if (credit && !comment.trim()) return setProblem("Напишите, за что зачёт.");
              onSave(preview.list);
            }}
          >
            Сохранить
          </button>
          <button type="button" className="secondary" onClick={onClose}>
            Отмена
          </button>
        </div>
      </div>
    </div>
  );
}
