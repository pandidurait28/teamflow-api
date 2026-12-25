import { Request, Response } from "express";
import * as checklistService from "@/modules/checklist/checklist.service";
import { TaskParam } from "@/modules/task/task.schema";
import {
  ChecklistInput,
  ChecklistItemParam,
  ChecklistParam,
  CreateItemInput,
  UpdateItemInput,
} from "@/modules/checklist/checklist.schema";

const contextOf = (req: Pick<Request<TaskParam>, "params" | "user" | "access">) => ({
  workspaceId: req.params.workspaceId,
  projectId: req.params.projectId,
  taskId: req.params.taskId,
  userId: req.user!.userId,
  access: req.access!,
});

// list checklists
export async function listChecklists(req: Request<TaskParam>, res: Response) {
  res.status(200).json(await checklistService.listChecklists(contextOf(req)));
}

// create checklist
export async function createChecklist(req: Request<TaskParam, unknown, ChecklistInput>, res: Response) {
  res.status(201).json(await checklistService.createChecklist(contextOf(req), req.body));
}

// rename checklist
export async function updateChecklist(req: Request<ChecklistParam, unknown, ChecklistInput>, res: Response) {
  res
    .status(200)
    .json(await checklistService.updateChecklist(contextOf(req), req.params.checklistId, req.body));
}

// delete checklist
export async function deleteChecklist(req: Request<ChecklistParam>, res: Response) {
  await checklistService.deleteChecklist(contextOf(req), req.params.checklistId);
  res.status(204).send();
}

// create item
export async function createItem(req: Request<ChecklistParam, unknown, CreateItemInput>, res: Response) {
  res.status(201).json(await checklistService.createItem(contextOf(req), req.params.checklistId, req.body));
}

// update item
export async function updateItem(req: Request<ChecklistItemParam, unknown, UpdateItemInput>, res: Response) {
  const { checklistId, itemId } = req.params;
  res.status(200).json(await checklistService.updateItem(contextOf(req), checklistId, itemId, req.body));
}

// delete item
export async function deleteItem(req: Request<ChecklistItemParam>, res: Response) {
  await checklistService.deleteItem(contextOf(req), req.params.checklistId, req.params.itemId);
  res.status(204).send();
}
