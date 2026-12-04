import { db } from "./db";
import { actor, staff } from "./security";

type Actor = Awaited<ReturnType<typeof actor>>;

/**
 * Что ждёт сотрудника сегодня: новые и взятые в работу заявки, работы портфолио
 * на модерации и запросы прикрепления. Только счётчики своего вуза.
 */
export async function staffAttention(a: Actor) {
  staff(a);
  const universityId = a.membership.universityId;
  const [submitted, inProgress, portfolio, enrollment] = await Promise.all([
    db.application.count({ where: { universityId, status: "SUBMITTED" } }),
    db.application.count({ where: { universityId, status: "IN_PROGRESS" } }),
    db.portfolioItem.count({ where: { universityId, status: "PENDING" } }),
    db.enrollmentRequest.count({
      where: {
        status: "PENDING",
        membership: { universityId, role: "STUDENT", status: "PENDING" },
      },
    }),
  ]);
  return { submitted, inProgress, portfolio, enrollment };
}
