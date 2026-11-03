import { Prisma, WorkspaceRole } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { assertProjectAccess } from "@/modules/project/project.service";
import { CreateTaskInput, UpdateTaskInput, MoveTaskInput } from "@/modules/task/task.schema";

// shapes

const userBrief = {
  userId: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

const cardSelect = {
  taskId: true,
  columnId: true,
  title: true,
  priority: true,
  dueDate: true,
  position: true,
  assignee: { select: userBrief },
  labels: { select: { label: { select: { labelId: true, name: true, color: true } } } },
} satisfies Prisma.TaskSelect;

const detailSelect = {
  ...cardSelect,
  projectId: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  creator: { select: userBrief },
} satisfies Prisma.TaskSelect;

type CardSource = Prisma.TaskGetPayload<{ select: typeof cardSelect }>;
type DetailSource = Prisma.TaskGetPayload<{ select: typeof detailSelect }>;

function toCard(t: CardSource) {
  return {
    taskId: t.taskId,
    columnId: t.columnId,
    title: t.title,
    priority: t.priority,
    dueDate: t.dueDate,
    position: t.position,
    assignee: t.assignee,
    labels: t.labels.map((l) => l.label),
  };
}

function toDetail(t: DetailSource) {
  return {
    ...toCard(t),
    projectId: t.projectId,
    description: t.description,
    createdBy: t.creator,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

export type TaskCardItem = ReturnType<typeof toCard>;
export type TaskDetailItem = ReturnType<typeof toDetail>;

// helpers

function isAdminRole(role: WorkspaceRole) {
  return role === WorkspaceRole.SUPER_ADMIN || role === WorkspaceRole.MANAGER;
}

const fullName = (u: { firstName: string; lastName: string | null }) =>
  [u.firstName, u.lastName].filter(Boolean).join(" ");

const dateKey = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

// put taskId at index in the list, everything else keeps its order
export function placeInList(ids: string[], taskId: string, index: number): string[] {
  const without = ids.filter((id) => id !== taskId);
  const at = Math.max(0, Math.min(index, without.length));
  return [...without.slice(0, at), taskId, ...without.slice(at)];
}

async function findColumn(projectId: string, columnId: string) {
  const column = await prisma.column.findFirst({
    where: { columnId, board: { projectId } },
    select: { columnId: true, name: true },
  });
  if (!column) throw ApiError.notFound("COLUMN_NOT_FOUND", "Column not found in this project");
  return column;
}

async function findTask(projectId: string, taskId: string) {
  const task = await prisma.task.findFirst({ where: { taskId, projectId }, select: detailSelect });
  if (!task) throw ApiError.notFound("TASK_NOT_FOUND", "Task not found");
  return task;
}

// assignee must be in the project
async function assertAssignable(projectId: string, userId: string) {
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { user: { select: userBrief } },
  });
  if (!member) {
    throw ApiError.badRequest("ASSIGNEE_NOT_IN_PROJECT", "The assignee must be a member of this project");
  }
  return member.user;
}

// labels must belong to the project
async function loadLabels(projectId: string, labelIds: string[]) {
  const unique = [...new Set(labelIds)];
  if (unique.length === 0) return [];
  const labels = await prisma.label.findMany({
    where: { projectId, labelId: { in: unique } },
    select: { labelId: true, name: true },
  });
  if (labels.length !== unique.length) {
    throw ApiError.badRequest("INVALID_LABELS", "One or more labels do not belong to this project");
  }
  return labels;
}

async function notifyAssigned(
  workspaceId: string,
  projectId: string,
  taskId: string,
  title: string,
  assigneeId: string
) {
  const workspace = await prisma.workspace.findUnique({ where: { workspaceId }, select: { slug: true } });
  await prisma.notification.create({
    data: {
      userId: assigneeId,
      type: "TASK_ASSIGNED",
      message: `You were assigned "${title}"`,
      link: workspace ? `/w/${workspace.slug}/projects/${projectId}/board?task=${taskId}` : null,
    },
  });
}

// tasks

// list every task of a project, board order
export async function listTasks(
  workspaceId: string,
  projectId: string,
  userId: string,
  role: WorkspaceRole
) {
  await assertProjectAccess(workspaceId, projectId, userId, role);
  const tasks = await prisma.task.findMany({
    where: { projectId },
    orderBy: [{ column: { position: "asc" } }, { position: "asc" }],
    select: cardSelect,
  });
  return tasks.map(toCard);
}

// get task
export async function getTask(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  role: WorkspaceRole
) {
  await assertProjectAccess(workspaceId, projectId, userId, role);
  return toDetail(await findTask(projectId, taskId));
}

// create task at the end of a column
export async function createTask(
  workspaceId: string,
  projectId: string,
  userId: string,
  role: WorkspaceRole,
  input: CreateTaskInput
) {
  await assertProjectAccess(workspaceId, projectId, userId, role);
  await findColumn(projectId, input.columnId);
  if (input.assigneeId) await assertAssignable(projectId, input.assigneeId);
  const labels = await loadLabels(projectId, input.labelIds ?? []);

  const last = await prisma.task.aggregate({
    where: { columnId: input.columnId },
    _max: { position: true },
  });

  const task = await prisma.task.create({
    data: {
      columnId: input.columnId,
      projectId,
      createdBy: userId,
      title: input.title,
      description: input.description || null,
      priority: input.priority,
      dueDate: input.dueDate ?? null,
      assigneeId: input.assigneeId ?? null,
      position: (last._max.position ?? -1) + 1,
      labels: { create: labels.map((l) => ({ labelId: l.labelId })) },
    },
    select: detailSelect,
  });

  if (input.assigneeId && input.assigneeId !== userId) {
    await notifyAssigned(workspaceId, projectId, task.taskId, task.title, input.assigneeId);
  }
  return toDetail(task);
}

// update task, every real change is written to the history
export async function updateTask(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  role: WorkspaceRole,
  input: UpdateTaskInput
) {
  await assertProjectAccess(workspaceId, projectId, userId, role);
  const existing = await findTask(projectId, taskId);

  const data: Prisma.TaskUpdateInput = {};
  const history: { fieldName: string; oldValue: string | null; newValue: string | null }[] = [];

  if (input.title !== undefined && input.title !== existing.title) {
    data.title = input.title;
    history.push({ fieldName: "title", oldValue: existing.title, newValue: input.title });
  }

  if (input.description !== undefined) {
    const next = input.description || null;
    if (next !== existing.description) {
      data.description = next;
      history.push({
        fieldName: "description",
        oldValue: existing.description?.slice(0, 200) ?? null,
        newValue: next?.slice(0, 200) ?? null,
      });
    }
  }

  if (input.priority !== undefined && input.priority !== existing.priority) {
    data.priority = input.priority;
    history.push({ fieldName: "priority", oldValue: existing.priority, newValue: input.priority });
  }

  if (input.dueDate !== undefined && dateKey(input.dueDate) !== dateKey(existing.dueDate)) {
    data.dueDate = input.dueDate;
    history.push({ fieldName: "dueDate", oldValue: dateKey(existing.dueDate), newValue: dateKey(input.dueDate) });
  }

  let newAssigneeId: string | null = null;
  if (input.assigneeId !== undefined && input.assigneeId !== (existing.assignee?.userId ?? null)) {
    const assignee = input.assigneeId ? await assertAssignable(projectId, input.assigneeId) : null;
    data.assignee = input.assigneeId ? { connect: { userId: input.assigneeId } } : { disconnect: true };
    newAssigneeId = input.assigneeId;
    history.push({
      fieldName: "assignee",
      oldValue: existing.assignee ? fullName(existing.assignee) : null,
      newValue: assignee ? fullName(assignee) : null,
    });
  }

  if (input.labelIds !== undefined) {
    const labels = await loadLabels(projectId, input.labelIds);
    const oldIds = existing.labels.map((l) => l.label.labelId).sort();
    const newIds = labels.map((l) => l.labelId).sort();
    if (oldIds.join() !== newIds.join()) {
      data.labels = { deleteMany: {}, create: labels.map((l) => ({ labelId: l.labelId })) };
      history.push({
        fieldName: "labels",
        oldValue: existing.labels.map((l) => l.label.name).join(", ") || null,
        newValue: labels.map((l) => l.name).join(", ") || null,
      });
    }
  }

  // nothing really changed
  if (history.length === 0) return toDetail(existing);

  const updated = await prisma.$transaction(async (tx) => {
    const task = await tx.task.update({ where: { taskId }, data, select: detailSelect });
    await tx.taskHistory.createMany({
      data: history.map((h) => ({ taskId, changedBy: userId, ...h })),
    });
    return task;
  });

  if (newAssigneeId && newAssigneeId !== userId) {
    await notifyAssigned(workspaceId, projectId, taskId, updated.title, newAssigneeId);
  }
  return toDetail(updated);
}

// move task to a column and index, positions are renumbered
export async function moveTask(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  role: WorkspaceRole,
  input: MoveTaskInput
) {
  await assertProjectAccess(workspaceId, projectId, userId, role);

  const task = await prisma.task.findFirst({
    where: { taskId, projectId },
    select: { taskId: true, columnId: true, column: { select: { name: true } } },
  });
  if (!task) throw ApiError.notFound("TASK_NOT_FOUND", "Task not found");
  const target = await findColumn(projectId, input.columnId);

  await prisma.$transaction(async (tx) => {
    const targetRows = await tx.task.findMany({
      where: { columnId: target.columnId },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      select: { taskId: true, position: true },
    });
    const ordered = placeInList(targetRows.map((r) => r.taskId), taskId, input.position);
    const currentPosition = new Map(targetRows.map((r) => [r.taskId, r.position]));

    for (const [index, id] of ordered.entries()) {
      if (id === taskId) {
        await tx.task.update({ where: { taskId }, data: { columnId: target.columnId, position: index } });
      } else if (currentPosition.get(id) !== index) {
        await tx.task.update({ where: { taskId: id }, data: { position: index } });
      }
    }

    if (task.columnId !== target.columnId) {
      // close the gap in the column it left
      const rest = await tx.task.findMany({
        where: { columnId: task.columnId },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
        select: { taskId: true, position: true },
      });
      for (const [index, row] of rest.entries()) {
        if (row.position !== index) {
          await tx.task.update({ where: { taskId: row.taskId }, data: { position: index } });
        }
      }
      await tx.taskHistory.create({
        data: { taskId, changedBy: userId, fieldName: "column", oldValue: task.column.name, newValue: target.name },
      });
    }
  });

  const moved = await prisma.task.findUniqueOrThrow({ where: { taskId }, select: cardSelect });
  return toCard(moved);
}

// delete task, admins, managers or the creator
export async function deleteTask(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  role: WorkspaceRole
) {
  await assertProjectAccess(workspaceId, projectId, userId, role);
  const task = await prisma.task.findFirst({
    where: { taskId, projectId },
    select: { createdBy: true },
  });
  if (!task) throw ApiError.notFound("TASK_NOT_FOUND", "Task not found");

  if (!isAdminRole(role) && task.createdBy !== userId) {
    throw ApiError.forbidden("INSUFFICIENT_ROLE", "Only the creator, a manager or an admin can delete this task");
  }
  await prisma.task.delete({ where: { taskId } });
}