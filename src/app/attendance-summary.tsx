import { attendanceLabel, attendanceMark, plural } from "@/lib/journal-rules";
import type { readMyAttendance } from "@/server/journal";

type Data = Awaited<ReturnType<typeof readMyAttendance>>;

/** Посещаемость студента за выбранный период: счётчики, дисциплины и список пропусков. */
export function AttendanceSummary({ data }: { data: Data }) {
  if (!data.total) return null;
  const d = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;
  return (
    <section className="paper-card attendance-summary" aria-labelledby="attendance-title">
      <h2 id="attendance-title">Посещаемость</h2>
      <div className="attendance-counts">
        <span data-tone={data.absent ? "warn" : undefined}>
          <strong>{data.absent}</strong> {plural(data.absent, ["пропуск", "пропуска", "пропусков"])}
        </span>
        <span>
          <strong>{data.excused}</strong> по уважительной
        </span>
        <span>
          <strong>{data.late}</strong> {plural(data.late, ["опоздание", "опоздания", "опозданий"])}
        </span>
        <span>
          из <strong>{data.total}</strong> {plural(data.total, ["отмеченной пары", "отмеченных пар", "отмеченных пар"])}
        </span>
      </div>
      {(data.absent > 0 || data.excused > 0 || data.late > 0) && (
        <details>
          <summary>Подробнее по дисциплинам</summary>
          <ul className="attendance-subjects">
            {data.subjects
              .filter((s) => s.absent || s.excused || s.late)
              .map((s) => (
                <li key={s.subjectId}>
                  <span>{s.name}</span>
                  <small>
                    {[s.absent && `Н ${s.absent}`, s.excused && `П ${s.excused}`, s.late && `О ${s.late}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </li>
              ))}
          </ul>
          <ul className="attendance-misses">
            {data.misses.map((m, i) => (
              <li key={i}>
                <span className="j-att" data-status={m.status} title={attendanceLabel[m.status]}>
                  {attendanceMark[m.status]}
                </span>
                {d(m.day)} · {m.subject}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
