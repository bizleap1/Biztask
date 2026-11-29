CREATE TABLE "Organization" (
  "id" SERIAL NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

INSERT INTO "Organization" ("id", "name", "updatedAt")
VALUES (1, 'Initial Organization', CURRENT_TIMESTAMP);

SELECT setval(pg_get_serial_sequence('"Organization"', 'id'), (SELECT MAX("id") FROM "Organization"));
CREATE UNIQUE INDEX "Organization_name_key" ON "Organization"("name");

ALTER TABLE "User" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "Department" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "Team" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "Client" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "Project" ADD COLUMN "organizationId" INTEGER;
ALTER TABLE "Task" ADD COLUMN "organizationId" INTEGER;

UPDATE "User" SET "organizationId" = 1;
UPDATE "Department" SET "organizationId" = 1;
UPDATE "Team" SET "organizationId" = 1;
UPDATE "Client" SET "organizationId" = 1;
UPDATE "Project" SET "organizationId" = 1;
UPDATE "Task" SET "organizationId" = 1;

ALTER TABLE "User" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Department" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Team" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Client" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Project" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Task" ALTER COLUMN "organizationId" SET NOT NULL;

DROP INDEX IF EXISTS "Department_name_key";
DROP INDEX IF EXISTS "Team_name_key";
CREATE UNIQUE INDEX "Department_organizationId_name_key"
  ON "Department"("organizationId", "name");
CREATE UNIQUE INDEX "Team_organizationId_name_key"
  ON "Team"("organizationId", "name");

CREATE INDEX "User_organizationId_idx" ON "User"("organizationId");
CREATE INDEX "Department_organizationId_idx" ON "Department"("organizationId");
CREATE INDEX "Team_organizationId_idx" ON "Team"("organizationId");
CREATE INDEX "Client_organizationId_idx" ON "Client"("organizationId");
CREATE INDEX "Project_organizationId_idx" ON "Project"("organizationId");
CREATE INDEX "Task_organizationId_idx" ON "Task"("organizationId");

ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Department" ADD CONSTRAINT "Department_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Team" ADD CONSTRAINT "Team_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Client" ADD CONSTRAINT "Client_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Project" ADD CONSTRAINT "Project_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
