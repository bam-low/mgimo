-- Реальные аккаунты: ссылки-приглашения и сброс пароля, согласие на ПДн, роль преподавателя.
-- AlterTable
ALTER TABLE "UniversityMembership" ADD COLUMN     "consentAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "Teacher" ADD COLUMN     "membershipId" TEXT;

-- CreateTable
CREATE TABLE "AccessLink" (
    "id" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "groupId" TEXT,
    "teacherId" TEXT,
    "userId" TEXT,
    "email" TEXT,
    "firstName" TEXT,
    "lastName" TEXT,
    "maxUses" INTEGER NOT NULL DEFAULT 1,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccessLink_tokenHash_key" ON "AccessLink"("tokenHash");

-- CreateIndex
CREATE INDEX "AccessLink_universityId_kind_createdAt_id_idx" ON "AccessLink"("universityId", "kind", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Teacher_membershipId_key" ON "Teacher"("membershipId");

-- CreateIndex
CREATE UNIQUE INDEX "Teacher_membershipId_universityId_key" ON "Teacher"("membershipId", "universityId");

-- AddForeignKey
ALTER TABLE "Teacher" ADD CONSTRAINT "Teacher_membershipId_universityId_fkey" FOREIGN KEY ("membershipId", "universityId") REFERENCES "UniversityMembership"("id", "universityId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessLink" ADD CONSTRAINT "AccessLink_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessLink" ADD CONSTRAINT "AccessLink_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "StudentGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessLink" ADD CONSTRAINT "AccessLink_teacherId_universityId_fkey" FOREIGN KEY ("teacherId", "universityId") REFERENCES "Teacher"("id", "universityId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessLink" ADD CONSTRAINT "AccessLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessLink" ADD CONSTRAINT "AccessLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Роль преподавателя.
ALTER TABLE "UniversityMembership" DROP CONSTRAINT "valid_role";
ALTER TABLE "UniversityMembership" ADD CONSTRAINT "valid_role" CHECK ("role" IN ('STUDENT','STAFF','TEACHER'));

-- Каждый вид ссылки заполняет только свои поля; одноразовые ссылки — на одно использование.
ALTER TABLE "AccessLink" ADD CONSTRAINT "AccessLink_values" CHECK (
 length("tokenHash") = 64 AND
 "maxUses" BETWEEN 1 AND 500 AND
 "uses" BETWEEN 0 AND "maxUses" AND
 "expiresAt" > "createdAt" AND
 ("revokedAt" IS NULL OR "revokedAt" >= "createdAt") AND
 ("email" IS NULL OR length("email") BETWEEN 3 AND 254) AND
 ("firstName" IS NULL OR length("firstName") BETWEEN 1 AND 80) AND
 ("lastName" IS NULL OR length("lastName") BETWEEN 1 AND 80) AND
 (
  ("kind" = 'GROUP_INVITE' AND "groupId" IS NOT NULL AND "teacherId" IS NULL AND "userId" IS NULL AND "email" IS NULL) OR
  ("kind" = 'STUDENT_INVITE' AND "groupId" IS NOT NULL AND "teacherId" IS NULL AND "userId" IS NULL AND "email" IS NOT NULL AND "firstName" IS NOT NULL AND "lastName" IS NOT NULL AND "maxUses" = 1) OR
  ("kind" = 'TEACHER_INVITE' AND "groupId" IS NULL AND "teacherId" IS NOT NULL AND "userId" IS NULL AND "maxUses" = 1) OR
  ("kind" = 'STAFF_INVITE' AND "groupId" IS NULL AND "teacherId" IS NULL AND "userId" IS NULL AND "maxUses" = 1) OR
  ("kind" = 'PASSWORD_RESET' AND "groupId" IS NULL AND "teacherId" IS NULL AND "userId" IS NOT NULL AND "maxUses" = 1)
 )
);
