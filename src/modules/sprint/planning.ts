import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";

type Db = Prisma.TransactionClient | typeof prisma;

// one planning change per project at a time, so a ticket can't slip into a sprint that is being completed
export async function lockProject(tx: Prisma.TransactionClient, projectId: string) {
  await tx.$queryRaw`SELECT 1 FROM "projects" WHERE "project_id" = ${projectId} FOR UPDATE`;
}

// work is done when it reaches the last column, a single column can't tell open from done
export async function findDoneColumnId(db: Db, projectId: string): Promise<string | null> {
  const columns = await db.column.findMany({
    where: { board: { projectId } },
    orderBy: { position: "asc" },
    select: { columnId: true },
  });
  return columns.length > 1 ? columns[columns.length - 1]!.columnId : null;
}

// another column can become the last one, its tickets count as done from now on
export async function fillCompletedAt(tx: Prisma.TransactionClient, projectId: string) {
  const doneId = await findDoneColumnId(tx, projectId);
  if (!doneId) return;
  await tx.task.updateMany({
    where: { columnId: doneId, completedAt: null },
    data: { completedAt: new Date() },
  });
}

// tickets can only be planned into a sprint that is still open
export async function assertOpenSprint(db: Db, projectId: string, sprintId: string) {
  const sprint = await db.sprint.findFirst({
    where: { sprintId, projectId },
    select: { name: true, status: true },
  });
  if (!sprint) throw ApiError.badRequest("INVALID_SPRINT", "Pick a sprint from this project");
  if (sprint.status === "COMPLETED") {
    throw ApiError.conflict("SPRINT_COMPLETED", "This sprint is already completed");
  }
  return sprint;
}

// position behind the last ticket of a sprint, or of the backlog
export async function nextBacklogPosition(db: Db, projectId: string, sprintId: string | null) {
  const last = await db.task.aggregate({
    where: { projectId, sprintId },
    _max: { backlogPosition: true },
  });
  return (last._max.backlogPosition ?? -1) + 1;
}

// save the order of a sprint or the backlog in one statement
export async function saveBacklogOrder(tx: Prisma.TransactionClient, taskIds: string[]) {
  await tx.$executeRaw`
    UPDATE "tasks" t
    SET "backlog_position" = o."position"::INTEGER - 1
    FROM unnest(${taskIds}::TEXT[]) WITH ORDINALITY AS o("task_id", "position")
    WHERE t."task_id" = o."task_id" AND t."backlog_position" <> o."position" - 1`;
}

// put tickets on top of another sprint or the backlog, they keep their order
export async function moveToTop(
  tx: Prisma.TransactionClient,
  projectId: string,
  taskIds: string[],
  sprintId: string | null
) {
  if (taskIds.length === 0) return;
  const rest = await tx.task.findMany({
    where: { projectId, sprintId, taskId: { notIn: taskIds } },
    orderBy: [{ backlogPosition: "asc" }, { number: "asc" }],
    select: { taskId: true },
  });
  await tx.task.updateMany({ where: { taskId: { in: taskIds } }, data: { sprintId } });
  await saveBacklogOrder(tx, [...taskIds, ...rest.map((t) => t.taskId)]);
}
