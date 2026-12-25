import { Request, Response } from "express";
import * as taskService from "@/modules/task/task.service";
import {
  ProjectTasksParam,
  TaskParam,
  CreateTaskInput,
  UpdateTaskInput,
  MoveTaskInput,
  PlanTaskInput,
} from "@/modules/task/task.schema";

// list tasks
export async function listTasks(req: Request<ProjectTasksParam>, res: Response) {
  const tasks = await taskService.listTasks(
    req.params.workspaceId,
    req.params.projectId,
    req.user!.userId,
    req.access!
  );
  res.status(200).json(tasks);
}

// get task
export async function getTask(req: Request<TaskParam>, res: Response) {
  const task = await taskService.getTask(
    req.params.workspaceId,
    req.params.projectId,
    req.params.taskId,
    req.user!.userId,
    req.access!
  );
  res.status(200).json(task);
}

// task history
export async function listTaskHistory(req: Request<TaskParam>, res: Response) {
  const history = await taskService.listTaskHistory(
    req.params.workspaceId,
    req.params.projectId,
    req.params.taskId,
    req.user!.userId,
    req.access!
  );
  res.status(200).json(history);
}

// create task
export async function createTask(
  req: Request<ProjectTasksParam, unknown, CreateTaskInput>,
  res: Response
) {
  const task = await taskService.createTask(
    req.params.workspaceId,
    req.params.projectId,
    req.user!.userId,
    req.access!,
    req.body
  );
  res.status(201).json(task);
}

// update task
export async function updateTask(
  req: Request<TaskParam, unknown, UpdateTaskInput>,
  res: Response
) {
  const task = await taskService.updateTask(
    req.params.workspaceId,
    req.params.projectId,
    req.params.taskId,
    req.user!.userId,
    req.access!,
    req.body
  );
  res.status(200).json(task);
}

// move task
export async function moveTask(
  req: Request<TaskParam, unknown, MoveTaskInput>,
  res: Response
) {
  const task = await taskService.moveTask(
    req.params.workspaceId,
    req.params.projectId,
    req.params.taskId,
    req.user!.userId,
    req.access!,
    req.body
  );
  res.status(200).json(task);
}

// plan task
export async function planTask(
  req: Request<TaskParam, unknown, PlanTaskInput>,
  res: Response
) {
  const task = await taskService.planTask(
    req.params.workspaceId,
    req.params.projectId,
    req.params.taskId,
    req.user!.userId,
    req.access!,
    req.body
  );
  res.status(200).json(task);
}

// delete task
export async function deleteTask(req: Request<TaskParam>, res: Response) {
  await taskService.deleteTask(
    req.params.workspaceId,
    req.params.projectId,
    req.params.taskId,
    req.user!.userId,
    req.access!
  );
  res.status(204).send();
}