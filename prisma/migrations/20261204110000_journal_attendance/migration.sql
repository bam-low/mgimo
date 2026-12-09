-- Журнал: посещаемость занятий и оценки за конкретное занятие.
-- AlterTable
ALTER TABLE "Grade" ADD COLUMN     "comment" TEXT,
ADD COLUMN     "entryId" TEXT,
ADD COLUMN     "entrySlot" INTEGER;

-- CreateTable
CREATE TABLE "Attendance" (
    "id" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Attendance_membershipId_universityId_idx" ON "Attendance"("membershipId", "universityId");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_entryId_membershipId_key" ON "Attendance"("entryId", "membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_id_universityId_key" ON "Attendance"("id", "universityId");

-- CreateIndex
CREATE INDEX "Grade_entryId_idx" ON "Grade"("entryId");

-- AddForeignKey
ALTER TABLE "Grade" ADD CONSTRAINT "Grade_entryId_universityId_fkey" FOREIGN KEY ("entryId", "universityId") REFERENCES "ScheduleEntry"("id", "universityId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_entryId_universityId_fkey" FOREIGN KEY ("entryId", "universityId") REFERENCES "ScheduleEntry"("id", "universityId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_membershipId_universityId_fkey" FOREIGN KEY ("membershipId", "universityId") REFERENCES "UniversityMembership"("id", "universityId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Отметка: «+» присутствие, «Н» пропуск, «П» уважительная причина, «О» опоздание.
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_values" CHECK (
 "status" IN ('PRESENT','ABSENT','EXCUSED','LATE') AND "version" > 0
);

-- Результат без занятия — как раньше; за занятие: позиции 1–2 — оценки, 3 — зачёт с комментарием.
-- Каждое условие явно проверяет IS NOT NULL: CHECK с результатом NULL считается выполненным.
ALTER TABLE "Grade" ADD CONSTRAINT "Grade_entry_slot" CHECK (
 ("entryId" IS NULL AND "entrySlot" IS NULL AND "comment" IS NULL) OR
 ("entryId" IS NOT NULL AND "kind" = 'MARK' AND "entrySlot" IS NOT NULL AND "entrySlot" IN (1,2) AND "comment" IS NULL) OR
 ("entryId" IS NOT NULL AND "kind" = 'CREDIT' AND "entrySlot" IS NOT NULL AND "entrySlot" = 3 AND "comment" IS NOT NULL AND length(btrim("comment")) BETWEEN 1 AND 300)
);
-- Одна действующая запись в каждой позиции ячейки; аннулированная позицию освобождает.
CREATE UNIQUE INDEX "Grade_entry_slot_active" ON "Grade"("entryId","membershipId","entrySlot") WHERE "entryId" IS NOT NULL AND NOT "voided";
