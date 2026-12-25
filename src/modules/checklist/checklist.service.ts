import { Prisma } from "@/generated/prisma/client";
import { Access } from "@/modules/rbac/access";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { assertTaskAccess } from "@/modules/task/task.service";
import { ChecklistInput, CreateItemInput, UpdateItemInput } from "@/modules/checklist/checklist.schema";

const MAX_CHECKLISTS = 10;
const MAX_ITEMS = 100;

// which task, and who is asking
export interface TaskContext {
  workspaceId: string;
  projectId: string;
  taskId: string;
  userId: string;
  access: Access;
}

const itemSelect = {
  checklistItemId: true,
  content: true,
  isDone: true,
  position: true,
} satisfies Prisma.ChecklistItemSelect;

const checklistSelect = {
  checklistId: true,
  title: true,
  position: true,
  items: { orderBy: { position: "asc" }, select: itemSelect },
} satisfies Prisma.ChecklistSelect;

const assertAccess = (ctx: TaskContext) =>
  assertTaskAccess(ctx.workspaceId, ctx.projectId, ctx.taskId, ctx.userId, ctx.access);

async function assertChecklist(ctx: TaskContext, checklistId: string) {
  await assertAccess(ctx);
  const checklist = await prisma.checklist.findFirst({
    where: { checklistId, taskId: ctx.taskId },
    select: { checklistId: true },
  });
  if (!checklist) throw ApiError.notFound("CHECKLIST_NOT_FOUND", "Checklist not found");
}

async function assertItem(ctx: TaskContext, checklistId: string, itemId: string) {
  await assertChecklist(ctx, checklistId);
  const item = await prisma.checklistItem.findFirst({
    where: { checklistItemId: itemId, checklistId },
    select: { checklistItemId: true },
  });
  if (!item) throw ApiError.notFound("CHECKLIST_ITEM_NOT_FOUND", "Checklist item not found");
}

// list checklists with their items
export async function listChecklists(ctx: TaskContext) {
  await assertAccess(ctx);
  return prisma.checklist.findMany({
    where: { taskId: ctx.taskId },
    orderBy: { position: "asc" },
    select: checklistSelect,
  });
}

// create checklist
export async function createChecklist(ctx: TaskContext, input: ChecklistInput) {
  await assertAccess(ctx);
  const stats = await prisma.checklist.aggregate({
    where: { taskId: ctx.taskId },
    _max: { position: true },
    _count: true,
  });
  if (stats._count >= MAX_CHECKLISTS) {
    throw ApiError.conflict("CHECKLIST_LIMIT", `A task can have at most ${MAX_CHECKLISTS} checklists`);
  }
  return prisma.checklist.create({
    data: { taskId: ctx.taskId, title: input.title, position: (stats._max.position ?? -1) + 1 },
    select: checklistSelect,
  });
}

// rename checklist
export async function updateChecklist(ctx: TaskContext, checklistId: string, input: ChecklistInput) {
  await assertChecklist(ctx, checklistId);
  return prisma.checklist.update({ where: { checklistId }, data: input, select: checklistSelect });
}

// delete checklist and its items
export async function deleteChecklist(ctx: TaskContext, checklistId: string) {
  await assertChecklist(ctx, checklistId);
  await prisma.checklist.delete({ where: { checklistId } });
}

// add item at the end
export async function createItem(ctx: TaskContext, checklistId: string, input: CreateItemInput) {
  await assertChecklist(ctx, checklistId);
  const stats = await prisma.checklistItem.aggregate({
    where: { checklistId },
    _max: { position: true },
    _count: true,
  });
  if (stats._count >= MAX_ITEMS) {
    throw ApiError.conflict("CHECKLIST_ITEM_LIMIT", `A checklist can have at most ${MAX_ITEMS} items`);
  }
  return prisma.checklistItem.create({
    data: { checklistId, content: input.content, position: (stats._max.position ?? -1) + 1 },
    select: itemSelect,
  });
}

// rename or tick item
export async function updateItem(
  ctx: TaskContext,
  checklistId: string,
  itemId: string,
  input: UpdateItemInput
) {
  await assertItem(ctx, checklistId, itemId);
  return prisma.checklistItem.update({
    where: { checklistItemId: itemId },
    data: input,
    select: itemSelect,
  });
}

// delete item
export async function deleteItem(ctx: TaskContext, checklistId: string, itemId: string) {
  await assertItem(ctx, checklistId, itemId);
  await prisma.checklistItem.delete({ where: { checklistItemId: itemId } });
}
