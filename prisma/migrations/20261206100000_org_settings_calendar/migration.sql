-- Настройки организации, ссылка на онлайн-занятие и подписка на календарь.
-- AlterTable
ALTER TABLE "University" ADD COLUMN     "brandColor" TEXT,
ADD COLUMN     "disabledModules" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'UNIVERSITY',
ADD COLUMN     "logo" BYTEA,
ADD COLUMN     "logoType" TEXT,
ADD COLUMN     "settingsVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "tagline" TEXT;

-- AlterTable
ALTER TABLE "ScheduleEntry" ADD COLUMN     "onlineUrl" TEXT;

-- AlterTable
ALTER TABLE "ScheduleTemplate" ADD COLUMN     "onlineUrl" TEXT;

-- CreateTable
CREATE TABLE "CalendarFeed" (
    "id" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CalendarFeed_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CalendarFeed_membershipId_key" ON "CalendarFeed"("membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarFeed_membershipId_universityId_key" ON "CalendarFeed"("membershipId", "universityId");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarFeed_tokenHash_key" ON "CalendarFeed"("tokenHash");

-- AddForeignKey
ALTER TABLE "CalendarFeed" ADD CONSTRAINT "CalendarFeed_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarFeed" ADD CONSTRAINT "CalendarFeed_membershipId_universityId_fkey" FOREIGN KEY ("membershipId", "universityId") REFERENCES "UniversityMembership"("id", "universityId") ON DELETE RESTRICT ON UPDATE CASCADE;
