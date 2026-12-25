import { Prisma } from "@/generated/prisma/client";
import { Access, can } from "@/modules/rbac/access";
import { P } from "@/modules/rbac/permissions.registry";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { assertProjectAccess } from "@/modules/project/project.service";
import {
  assertOpenSprint,
  findDoneColumnId,
  lockProject,
  nextBacklogPosition,
  saveBacklogOrder,
} from "@/modules/sprint/planning";
import { CreateTaskInput, UpdateTaskInput, MoveTaskInput, PlanTaskInput } from "@/modules/task/task.schema";

const HISTORY_LIMIT = 200;

// shapes

export const userBrief = {
  userId: true,
  firstName: true,
  lastName: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

export const cardSelect = {
  taskId: true,
  columnId: true,
  number: true,
  type: true,
  title: true,
  priority: true,
  dueDate: true,
  position: true,
  backlogPosition: true,
  storyPoints: true,
  sprint: { select: { sprintId: true, name: true } },
  assignee: { select: userBrief },
  project: { select: { key: true } },
  epic: { select: { taskId: true, number: true, title: true } },
  labels: { select: { label: { select: { labelId: true, name: true, color: true } } } },
  checklists: { select: { items: { select: { isDone: true } } } },
  // deleted comments that still hold replies have no content, don't count them
  _count: { select: { comments: { where: { contentMarkdown: { not: "" } } }, attachments: true } },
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

// CP-12
export const ticketKey = (projectKey: string, number: number) => `${projectKey}-${number}`;

export function toCard(t: CardSource) {
  const items = t.checklists.flatMap((c) => c.items);
  return {
    taskId: t.taskId,
    columnId: t.columnId,
    key: ticketKey(t.project.key, t.number),
    type: t.type,
    // epic and ticket are always in the same project
    epic: t.epic && {
      taskId: t.epic.taskId,
      key: ticketKey(t.project.key, t.epic.number),
      title: t.epic.title,
    },
    title: t.title,
    priority: t.priority,
    dueDate: t.dueDate,
    position: t.position,
    backlogPosition: t.backlogPosition,
    storyPoints: t.storyPoints,
    sprint: t.sprint,
    assignee: t.assignee,
    labels: t.labels.map((l) => l.label),
    commentCount: t._count.comments,
    attachmentCount: t._count.attachments,
    checklistTotal: items.length,
    checklistDone: items.filter((i) => i.isDone).length,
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

export const fullName = (u: { firstName: string; lastName: string | null }) =>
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

// caller can open the project and the task is in it, used by comments, checklists and attachments
export async function assertTaskAccess(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  access: Access
) {
  await assertProjectAccess(workspaceId, projectId, userId, access);
  const task = await prisma.task.findFirst({
    where: { taskId, projectId },
    select: { taskId: true, title: true, createdBy: true, assigneeId: true },
  });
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

// a ticket can only join an epic of its own project
async function assertEpic(projectId: string, epicId: string) {
  const epic = await prisma.task.findFirst({
    where: { taskId: epicId, projectId, type: "EPIC" },
    select: { title: true },
  });
  if (!epic) throw ApiError.badRequest("INVALID_EPIC", "Pick an epic from this project");
  return epic;
}

// an epic is as big as its tickets, so it is never estimated or planned itself
const epicInSprint = () =>
  ApiError.badRequest("EPIC_IN_SPRINT", "Plan and estimate the tickets of an epic, not the epic itself");

const epicInEpic = () => ApiError.badRequest("EPIC_IN_EPIC", "An epic can't belong to another epic");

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
  access: Access
) {
  await assertProjectAccess(workspaceId, projectId, userId, access);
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
  access: Access
) {
  await assertProjectAccess(workspaceId, projectId, userId, access);
  return toDetail(await findTask(projectId, taskId));
}

// every recorded change of a task, newest first
export async function listTaskHistory(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  access: Access
) {
  await assertTaskAccess(workspaceId, projectId, taskId, userId, access);
  const rows = await prisma.taskHistory.findMany({
    where: { taskId },
    orderBy: { createdAt: "desc" },
    take: HISTORY_LIMIT,
    select: {
      taskHistoryId: true,
      fieldName: true,
      oldValue: true,
      newValue: true,
      createdAt: true,
      changer: { select: userBrief },
    },
  });
  return rows.map(({ changer, ...row }) => ({ ...row, changedBy: changer }));
}

// create task at the end of a column
export async function createTask(
  workspaceId: string,
  projectId: string,
  userId: string,
  access: Access,
  input: CreateTaskInput
) {
  await assertProjectAccess(workspaceId, projectId, userId, access);
  await findColumn(projectId, input.columnId);
  if (input.assigneeId) await assertAssignable(projectId, input.assigneeId);
  const labels = await loadLabels(projectId, input.labelIds ?? []);
  if (input.epicId) {
    if (input.type === "EPIC") throw epicInEpic();
    await assertEpic(projectId, input.epicId);
  }
  if (input.type === "EPIC" && (input.sprintId || input.storyPoints != null)) throw epicInSprint();
  const sprintId = input.sprintId ?? null;

  const task = await prisma.$transaction(async (tx) => {
    // the update locks the project row, so two tickets never get the same number or position
    const { lastTaskNumber } = await tx.project.update({
      where: { projectId },
      data: { lastTaskNumber: { increment: 1 } },
      select: { lastTaskNumber: true },
    });
    const last = await tx.task.aggregate({
      where: { columnId: input.columnId },
      _max: { position: true },
    });
    if (sprintId) await assertOpenSprint(tx, projectId, sprintId);
    const isDone = input.columnId === (await findDoneColumnId(tx, projectId));

    return tx.task.create({
      data: {
        number: lastTaskNumber,
        type: input.type,
        epicId: input.epicId ?? null,
        columnId: input.columnId,
        projectId,
        createdBy: userId,
        title: input.title,
        description: input.description || null,
        priority: input.priority,
        dueDate: input.dueDate ?? null,
        assigneeId: input.assigneeId ?? null,
        position: (last._max.position ?? -1) + 1,
        sprintId,
        backlogPosition: await nextBacklogPosition(tx, projectId, sprintId),
        storyPoints: input.storyPoints ?? null,
        completedAt: isDone ? new Date() : null,
        labels: { create: labels.map((l) => ({ labelId: l.labelId })) },
      },
      select: detailSelect,
    });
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
  access: Access,
  input: UpdateTaskInput
) {
  await assertProjectAccess(workspaceId, projectId, userId, access);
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

  const type = input.type ?? existing.type;
  if (type !== existing.type) {
    if (existing.type === "EPIC" && (await prisma.task.count({ where: { epicId: taskId } })) > 0) {
      throw ApiError.conflict("EPIC_NOT_EMPTY", "Move the tickets out of this epic before changing its type");
    }
    data.type = type;
    history.push({ fieldName: "type", oldValue: existing.type, newValue: type });
  }

  if (type === "EPIC" && input.epicId) throw epicInEpic();
  // turning a ticket into an epic also takes it out of its own epic
  const epicId = type === "EPIC" ? null : input.epicId;
  if (epicId !== undefined && epicId !== (existing.epic?.taskId ?? null)) {
    const epic = epicId ? await assertEpic(projectId, epicId) : null;
    data.epic = epicId ? { connect: { taskId: epicId } } : { disconnect: true };
    history.push({ fieldName: "epic", oldValue: existing.epic?.title ?? null, newValue: epic?.title ?? null });
  }

  if (type === "EPIC" && (input.sprintId || input.storyPoints != null)) throw epicInSprint();
  const storyPoints = type === "EPIC" ? null : input.storyPoints;
  if (storyPoints !== undefined && storyPoints !== existing.storyPoints) {
    data.storyPoints = storyPoints;
    history.push({
      fieldName: "storyPoints",
      oldValue: existing.storyPoints?.toString() ?? null,
      newValue: storyPoints?.toString() ?? null,
    });
  }

  const sprintId = type === "EPIC" ? null : input.sprintId;
  const sprintChanged = sprintId !== undefined && sprintId !== (existing.sprint?.sprintId ?? null);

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
  if (history.length === 0 && !sprintChanged) return toDetail(existing);

  const updated = await prisma.$transaction(async (tx) => {
    if (sprintChanged) {
      await lockProject(tx, projectId);
      const sprint = sprintId ? await assertOpenSprint(tx, projectId, sprintId) : null;
      data.sprint = sprintId ? { connect: { sprintId } } : { disconnect: true };
      data.backlogPosition = await nextBacklogPosition(tx, projectId, sprintId);
      history.push({ fieldName: "sprint", oldValue: existing.sprint?.name ?? null, newValue: sprint?.name ?? null });
    }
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
  access: Access,
  input: MoveTaskInput
) {
  await assertProjectAccess(workspaceId, projectId, userId, access);

  const task = await prisma.task.findFirst({
    where: { taskId, projectId },
    select: {
      taskId: true,
      columnId: true,
      column: { select: { name: true } },
      sprint: { select: { name: true, status: true } },
    },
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

      const doneId = await findDoneColumnId(tx, projectId);
      if (target.columnId === doneId) {
        await tx.task.update({ where: { taskId }, data: { completedAt: new Date() } });
      } else if (task.columnId === doneId) {
        // reopened, a completed sprint only keeps finished work so it goes back to the backlog
        const leavesSprint = task.sprint?.status === "COMPLETED";
        await tx.task.update({
          where: { taskId },
          data: {
            completedAt: null,
            ...(leavesSprint && {
              sprintId: null,
              backlogPosition: await nextBacklogPosition(tx, projectId, null),
            }),
          },
        });
        if (leavesSprint) {
          await tx.taskHistory.create({
            data: { taskId, changedBy: userId, fieldName: "sprint", oldValue: task.sprint!.name, newValue: null },
          });
        }
      }
    }
  });

  const moved = await prisma.task.findUniqueOrThrow({ where: { taskId }, select: cardSelect });
  return toCard(moved);
}

// plan task: choose its sprint and its place in the backlog
export async function planTask(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  access: Access,
  { sprintId, beforeTaskId }: PlanTaskInput
) {
  await assertProjectAccess(workspaceId, projectId, userId, access);

  const planned = await prisma.$transaction(async (tx) => {
    await lockProject(tx, projectId);
    const task = await tx.task.findFirst({
      where: { taskId, projectId },
      select: { type: true, sprint: { select: { sprintId: true, name: true } } },
    });
    if (!task) throw ApiError.notFound("TASK_NOT_FOUND", "Task not found");
    if (task.type === "EPIC") throw epicInSprint();

    if (sprintId !== (task.sprint?.sprintId ?? null)) {
      const sprint = sprintId ? await assertOpenSprint(tx, projectId, sprintId) : null;
      await tx.task.update({ where: { taskId }, data: { sprintId } });
      await tx.taskHistory.create({
        data: {
          taskId,
          changedBy: userId,
          fieldName: "sprint",
          oldValue: task.sprint?.name ?? null,
          newValue: sprint?.name ?? null,
        },
      });
    }

    const rows = await tx.task.findMany({
      where: { projectId, sprintId },
      orderBy: [{ backlogPosition: "asc" }, { number: "asc" }],
      select: { taskId: true },
    });
    const others = rows.map((r) => r.taskId).filter((id) => id !== taskId);
    // the other ticket may have moved in the meantime, then this one goes to the end
    const at = beforeTaskId ? others.indexOf(beforeTaskId) : -1;
    await saveBacklogOrder(tx, placeInList(others, taskId, at === -1 ? others.length : at));

    return tx.task.findUniqueOrThrow({ where: { taskId }, select: cardSelect });
  });
  return toCard(planned);
}

// delete task: the creator, or anyone with task:delete_any
export async function deleteTask(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  access: Access
) {
  await assertProjectAccess(workspaceId, projectId, userId, access);
  const task = await prisma.task.findFirst({
    where: { taskId, projectId },
    select: { createdBy: true },
  });
  if (!task) throw ApiError.notFound("TASK_NOT_FOUND", "Task not found");

  if (!can(access, P.taskDeleteAny) && task.createdBy !== userId) {
    throw ApiError.forbidden("MISSING_PERMISSION", "Only the creator or someone allowed to delete any task can delete this task");
  }
  await prisma.task.delete({ where: { taskId } });
}