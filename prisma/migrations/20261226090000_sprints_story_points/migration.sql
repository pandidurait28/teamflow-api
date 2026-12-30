-- CreateEnum
CREATE TYPE "SprintStatus" AS ENUM ('PLANNED', 'ACTIVE', 'COMPLETED');

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "backlog_position" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "completed_at" TIMESTAMP(3),
ADD COLUMN     "sprint_id" TEXT,
ADD COLUMN     "story_points" INTEGER;

-- CreateTable
CREATE TABLE "sprints" (
    "sprint_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "goal" TEXT,
    "status" "SprintStatus" NOT NULL DEFAULT 'PLANNED',
    "start_date" TIMESTAMP(3),
    "end_date" TIMESTAMP(3),
    "committed_count" INTEGER,
    "committed_points" INTEGER,
    "completed_count" INTEGER,
    "completed_points" INTEGER,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sprints_pkey" PRIMARY KEY ("sprint_id")
);

-- CreateIndex
CREATE INDEX "sprints_project_id_status_idx" ON "sprints"("project_id", "status");

-- CreateIndex
CREATE INDEX "tasks_sprint_id_idx" ON "tasks"("sprint_id");

-- AddForeignKey
ALTER TABLE "sprints" ADD CONSTRAINT "sprints_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("project_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_sprint_id_fkey" FOREIGN KEY ("sprint_id") REFERENCES "sprints"("sprint_id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Backlog order of existing tasks: same order as the board, column by column
UPDATE "tasks" t
SET "backlog_position" = ranked."rank"
FROM (
  SELECT ta."task_id",
         (row_number() OVER (
           PARTITION BY ta."project_id"
           ORDER BY c."position", ta."position", ta."number"
         ) - 1)::INTEGER AS "rank"
  FROM "tasks" ta
  JOIN "columns" c ON c."column_id" = ta."column_id"
) ranked
WHERE ranked."task_id" = t."task_id";

-- Tasks already in the last column are done: use the day of their last move, or their last change
UPDATE "tasks" t
SET "completed_at" = COALESCE(
  (SELECT max(h."created_at") FROM "task_history" h WHERE h."task_id" = t."task_id" AND h."field_name" = 'column'),
  t."updated_at"
)
FROM "columns" c
WHERE c."column_id" = t."column_id"
  AND c."position" > 0
  AND c."position" = (SELECT max(o."position") FROM "columns" o WHERE o."board_id" = c."board_id");

-- New permission, given to every role that already manages board columns
INSERT INTO "permissions" ("permission_id", "key", "resource", "action", "description")
VALUES (gen_random_uuid()::TEXT, 'sprint:manage', 'sprint', 'manage', 'Create, edit, start, complete and delete sprints')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT rp."role_id", added."permission_id"
FROM "role_permissions" rp
JOIN "permissions" existing ON existing."permission_id" = rp."permission_id" AND existing."key" = 'column:manage'
CROSS JOIN "permissions" added
WHERE added."key" = 'sprint:manage'
ON CONFLICT DO NOTHING;
