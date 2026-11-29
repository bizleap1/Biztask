UPDATE "User"
SET "role" = 'OperationsManager'
WHERE "role" = 'Manager';

CREATE TABLE "ProjectMembership" (
  "id" SERIAL NOT NULL,
  "projectId" INTEGER NOT NULL,
  "userId" INTEGER NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'Member',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProjectMembership_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProjectMembership_projectId_fkey"
    FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProjectMembership_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ProjectMembership_projectId_userId_key"
  ON "ProjectMembership"("projectId", "userId");
CREATE INDEX "ProjectMembership_userId_idx"
  ON "ProjectMembership"("userId");
