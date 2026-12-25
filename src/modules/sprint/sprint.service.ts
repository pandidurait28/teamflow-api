import { Prisma } from "@/generated/prisma/client";
import { Access } from "@/modules/rbac/access";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { assertProjectAccess } from "@/modules/project/project.service";
import { assertOpenSprint, findDoneColumnId, lockProject, moveToTop } from "@/modules/sprint/planning";
import {
  CompleteSprintInput,
  CreateSprintInput,
  StartSprintInput,
  UpdateSprintInput,
} from "@/modules/sprint/sprint.schema";

const MAX_OPEN_SPRINTS = 20;

// which project, and who is asking
export interface SprintContext {
  workspaceId: string;
  projectId: string;
  userId: string;
  access: Access;
}

const sprintSelect = {
  sprintId: true,
  name: true,
  goal: true,
  status: true,
  startDate: true,
  endDate: true,
  committedCount: true,
  committedPoints: true,
  completedCount: true,
  completedPoints: true,
  completedAt: true,
  createdAt: true,
} satisfies Prisma.SprintSelect;

const assertAccess = (ctx: SprintContext) =>
  assertProjectAccess(ctx.workspaceId, ctx.projectId, ctx.userId, ctx.access);

async function findSprint(tx: Prisma.TransactionClient, projectId: string, sprintId: string) {
  const sprint = await tx.sprint.findFirst({ where: { sprintId, projectId }, select: sprintSelect });
  if (!sprint) throw ApiError.notFound("SPRINT_NOT_FOUND", "Sprint not found");
  return sprint;
}

function assertDates(startDate: Date | null, endDate: Date | null) {
  if (startDate && endDate && endDate <= startDate) {
    throw ApiError.badRequest("INVALID_SPRINT_DATES", "The end date must be after the start date");
  }
}

// one higher than the highest "Sprint N", so a name isn't used twice after a delete
function nextName(names: string[]) {
  const numbers = names.map((name) => Number(/^Sprint (\d{1,6})$/.exec(name)?.[1] ?? 0));
  return `Sprint ${Math.max(0, ...numbers) + 1}`;
}

const sumPoints = (tasks: { storyPoints: number | null }[]) =>
  tasks.reduce((sum, t) => sum + (t.storyPoints ?? 0), 0);

// list sprints, oldest first
export async function listSprints(ctx: SprintContext) {
  await assertAccess(ctx);
  return prisma.sprint.findMany({
    where: { projectId: ctx.projectId },
    orderBy: { createdAt: "asc" },
    select: sprintSelect,
  });
}

// create sprint
export async function createSprint(ctx: SprintContext, input: CreateSprintInput) {
  await assertAccess(ctx);
  return prisma.$transaction(async (tx) => {
    await lockProject(tx, ctx.projectId);
    const existing = await tx.sprint.findMany({
      where: { projectId: ctx.projectId },
      select: { name: true, status: true },
    });
    if (existing.filter((s) => s.status !== "COMPLETED").length >= MAX_OPEN_SPRINTS) {
      throw ApiError.conflict("SPRINT_LIMIT", `A project can have at most ${MAX_OPEN_SPRINTS} open sprints`);
    }
    return tx.sprint.create({
      data: {
        projectId: ctx.projectId,
        name: input.name ?? nextName(existing.map((s) => s.name)),
        goal: input.goal || null,
      },
      select: sprintSelect,
    });
  });
}

// update sprint, a completed one is history and stays as it is
export async function updateSprint(ctx: SprintContext, sprintId: string, input: UpdateSprintInput) {
  await assertAccess(ctx);
  return prisma.$transaction(async (tx) => {
    await lockProject(tx, ctx.projectId);
    const sprint = await findSprint(tx, ctx.projectId, sprintId);
    if (sprint.status === "COMPLETED") {
      throw ApiError.conflict("SPRINT_COMPLETED", "A completed sprint can't be edited");
    }
    const startDate = input.startDate === undefined ? sprint.startDate : input.startDate;
    const endDate = input.endDate === undefined ? sprint.endDate : input.endDate;
    if (sprint.status === "ACTIVE" && (!startDate || !endDate)) {
      throw ApiError.badRequest("INVALID_SPRINT_DATES", "An active sprint needs a start and an end date");
    }
    assertDates(startDate, endDate);

    return tx.sprint.update({
      where: { sprintId },
      data: { name: input.name, goal: input.goal === "" ? null : input.goal, startDate, endDate },
      select: sprintSelect,
    });
  });
}

// start sprint, only one can be active in a project
export async function startSprint(ctx: SprintContext, sprintId: string, input: StartSprintInput) {
  await assertAccess(ctx);
  assertDates(input.startDate, input.endDate);

  return prisma.$transaction(async (tx) => {
    await lockProject(tx, ctx.projectId);
    const sprint = await findSprint(tx, ctx.projectId, sprintId);
    if (sprint.status !== "PLANNED") {
      throw ApiError.conflict("SPRINT_NOT_PLANNED", "This sprint has already been started");
    }
    const active = await tx.sprint.findFirst({
      where: { projectId: ctx.projectId, status: "ACTIVE" },
      select: { name: true },
    });
    if (active) {
      throw ApiError.conflict("SPRINT_ALREADY_ACTIVE", `Complete ${active.name} before starting another sprint`);
    }
    const tasks = await tx.task.findMany({ where: { sprintId }, select: { storyPoints: true } });
    if (tasks.length === 0) {
      throw ApiError.conflict("SPRINT_EMPTY", "Add at least one ticket before starting the sprint");
    }

    return tx.sprint.update({
      where: { sprintId },
      data: {
        name: input.name,
        goal: input.goal === "" ? null : input.goal,
        startDate: input.startDate,
        endDate: input.endDate,
        status: "ACTIVE",
        committedCount: tasks.length,
        committedPoints: sumPoints(tasks),
      },
      select: sprintSelect,
    });
  });
}

// complete sprint, unfinished tickets move on to another sprint or the backlog
export async function completeSprint(ctx: SprintContext, sprintId: string, { moveToSprintId }: CompleteSprintInput) {
  await assertAccess(ctx);

  return prisma.$transaction(async (tx) => {
    await lockProject(tx, ctx.projectId);
    const sprint = await findSprint(tx, ctx.projectId, sprintId);
    if (sprint.status !== "ACTIVE") {
      throw ApiError.conflict("SPRINT_NOT_ACTIVE", "Only an active sprint can be completed");
    }
    if (moveToSprintId === sprintId) {
      throw ApiError.badRequest("INVALID_SPRINT", "Unfinished tickets must move to another sprint or the backlog");
    }
    const target = moveToSprintId ? await assertOpenSprint(tx, ctx.projectId, moveToSprintId) : null;

    const doneId = await findDoneColumnId(tx, ctx.projectId);
    const tasks = await tx.task.findMany({
      where: { sprintId },
      orderBy: [{ backlogPosition: "asc" }, { number: "asc" }],
      select: { taskId: true, columnId: true, storyPoints: true },
    });
    const done = tasks.filter((t) => t.columnId === doneId);
    const unfinished = tasks.filter((t) => t.columnId !== doneId);

    await moveToTop(tx, ctx.projectId, unfinished.map((t) => t.taskId), moveToSprintId);
    await tx.taskHistory.createMany({
      data: unfinished.map(({ taskId }) => ({
        taskId,
        changedBy: ctx.userId,
        fieldName: "sprint",
        oldValue: sprint.name,
        newValue: target?.name ?? null,
      })),
    });

    return tx.sprint.update({
      where: { sprintId },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        completedCount: done.length,
        completedPoints: sumPoints(done),
      },
      select: sprintSelect,
    });
  });
}

// delete a planned sprint, its tickets go back to the backlog
export async function deleteSprint(ctx: SprintContext, sprintId: string) {
  await assertAccess(ctx);
  await prisma.$transaction(async (tx) => {
    await lockProject(tx, ctx.projectId);
    const sprint = await findSprint(tx, ctx.projectId, sprintId);
    if (sprint.status !== "PLANNED") {
      throw ApiError.conflict("SPRINT_NOT_PLANNED", "Only a sprint that hasn't started can be deleted");
    }
    const tasks = await tx.task.findMany({
      where: { sprintId },
      orderBy: [{ backlogPosition: "asc" }, { number: "asc" }],
      select: { taskId: true },
    });
    await moveToTop(tx, ctx.projectId, tasks.map((t) => t.taskId), null);
    await tx.sprint.delete({ where: { sprintId } });
  });
}
