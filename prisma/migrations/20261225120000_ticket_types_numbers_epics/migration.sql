-- Ticket types, per-project ticket numbers (TF-12) and epics.
-- Existing projects get a key made from their name, existing tasks become type TASK
-- and are numbered in the order they were created.

-- CreateEnum
CREATE TYPE "TaskType" AS ENUM ('EPIC', 'STORY', 'TASK', 'BUG');

-- AlterTable
ALTER TABLE "projects" ADD COLUMN "key" VARCHAR(10),
ADD COLUMN "last_task_number" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN "number" INTEGER,
ADD COLUMN "type" "TaskType" NOT NULL DEFAULT 'TASK',
ADD COLUMN "epic_id" TEXT;

-- Backfill project keys: initials of a longer name ("Customer portal" -> CP),
-- the first letters of a single word ("Website" -> WEB), numbered when taken (CP2)
DO $$
DECLARE
  project RECORD;
  words TEXT[];
  base TEXT;
  candidate TEXT;
  suffix INTEGER;
BEGIN
  FOR project IN
    SELECT "project_id", "workspace_id", "name" FROM "projects" ORDER BY "created_at", "project_id"
  LOOP
    words := array_remove(regexp_split_to_array(upper(project."name"), '[^A-Z0-9]+'), '');

    IF coalesce(array_length(words, 1), 0) >= 2 THEN
      SELECT string_agg(left(word, 1), '' ORDER BY position) INTO base
      FROM unnest(words) WITH ORDINALITY AS w(word, position)
      WHERE position <= 4;
    ELSE
      base := left(coalesce(words[1], ''), 3);
    END IF;

    -- a key starts with a letter and has at least two characters
    IF base IS NULL OR base !~ '^[A-Z][A-Z0-9]+$' THEN
      base := 'PRJ';
    END IF;

    candidate := base;
    suffix := 2;
    WHILE EXISTS (
      SELECT 1 FROM "projects" p WHERE p."workspace_id" = project."workspace_id" AND p."key" = candidate
    ) LOOP
      candidate := base || suffix;
      suffix := suffix + 1;
    END LOOP;

    UPDATE "projects" SET "key" = candidate WHERE "project_id" = project."project_id";
  END LOOP;
END $$;

-- Backfill ticket numbers, oldest first
UPDATE "tasks" t
SET "number" = numbered."number"
FROM (
  SELECT "task_id", row_number() OVER (PARTITION BY "project_id" ORDER BY "created_at", "task_id") AS "number"
  FROM "tasks"
) numbered
WHERE numbered."task_id" = t."task_id";

UPDATE "projects" p
SET "last_task_number" = counted."total"
FROM (SELECT "project_id", count(*)::INTEGER AS "total" FROM "tasks" GROUP BY "project_id") counted
WHERE counted."project_id" = p."project_id";

-- Every row has a value now
ALTER TABLE "projects" ALTER COLUMN "key" SET NOT NULL;
ALTER TABLE "tasks" ALTER COLUMN "number" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "projects_workspace_id_key_key" ON "projects"("workspace_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_project_id_number_key" ON "tasks"("project_id", "number");

-- CreateIndex
CREATE INDEX "tasks_epic_id_idx" ON "tasks"("epic_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_epic_id_fkey" FOREIGN KEY ("epic_id") REFERENCES "tasks"("task_id") ON DELETE SET NULL ON UPDATE CASCADE;
