import { Request, Response } from "express";
import * as sprintService from "@/modules/sprint/sprint.service";
import { ProjectTasksParam } from "@/modules/task/task.schema";
import {
  CompleteSprintInput,
  CreateSprintInput,
  SprintParam,
  StartSprintInput,
  UpdateSprintInput,
} from "@/modules/sprint/sprint.schema";

const contextOf = (req: Pick<Request<ProjectTasksParam>, "params" | "user" | "access">) => ({
  workspaceId: req.params.workspaceId,
  projectId: req.params.projectId,
  userId: req.user!.userId,
  access: req.access!,
});

// list sprints
export async function listSprints(req: Request<ProjectTasksParam>, res: Response) {
  res.status(200).json(await sprintService.listSprints(contextOf(req)));
}

// create sprint
export async function createSprint(req: Request<ProjectTasksParam, unknown, CreateSprintInput>, res: Response) {
  res.status(201).json(await sprintService.createSprint(contextOf(req), req.body));
}

// update sprint
export async function updateSprint(req: Request<SprintParam, unknown, UpdateSprintInput>, res: Response) {
  res.status(200).json(await sprintService.updateSprint(contextOf(req), req.params.sprintId, req.body));
}

// start sprint
export async function startSprint(req: Request<SprintParam, unknown, StartSprintInput>, res: Response) {
  res.status(200).json(await sprintService.startSprint(contextOf(req), req.params.sprintId, req.body));
}

// complete sprint
export async function completeSprint(req: Request<SprintParam, unknown, CompleteSprintInput>, res: Response) {
  res.status(200).json(await sprintService.completeSprint(contextOf(req), req.params.sprintId, req.body));
}

// delete sprint
export async function deleteSprint(req: Request<SprintParam>, res: Response) {
  await sprintService.deleteSprint(contextOf(req), req.params.sprintId);
  res.status(204).send();
}
