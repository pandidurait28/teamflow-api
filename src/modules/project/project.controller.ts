import { Request, Response } from "express";
import * as projectService from "@/modules/project/project.service";
import {
  WorkspaceParam,
  ProjectParam,
  ProjectMemberParam,
  LabelParam,
  ColumnParam,
  ListProjectsQuery,
  CreateProjectInput,
  UpdateProjectInput,
  AddProjectMemberInput,
  CreateLabelInput,
  UpdateLabelInput,
  CreateColumnInput,
  UpdateColumnInput,
  ReorderColumnsInput,
} from "@/modules/project/project.schema";

// create project
export async function createProject(
  req: Request<WorkspaceParam, unknown, CreateProjectInput>,
  res: Response
) {
  const project = await projectService.createProject(req.params.workspaceId, req.user!.userId, req.body);
  res.status(201).json(project);
}

// list projects
export async function listProjects(
  req: Request<WorkspaceParam, unknown, unknown, ListProjectsQuery>,
  res: Response
) {
  const projects = await projectService.listProjects(
    req.params.workspaceId,
    req.user!.userId,
    req.workspaceRole!,
    req.query.archived
  );
  res.status(200).json(projects);
}

// get project
export async function getProject(req: Request<ProjectParam>, res: Response) {
  const project = await projectService.getProject(
    req.params.workspaceId,
    req.params.projectId,
    req.user!.userId,
    req.workspaceRole!
  );
  res.status(200).json(project);
}

// update project
export async function updateProject(
  req: Request<ProjectParam, unknown, UpdateProjectInput>,
  res: Response
) {
  const project = await projectService.updateProject(
    req.params.workspaceId,
    req.params.projectId,
    req.user!.userId,
    req.body
  );
  res.status(200).json(project);
}

// delete project
export async function deleteProject(req: Request<ProjectParam>, res: Response) {
  await projectService.deleteProject(req.params.workspaceId, req.params.projectId);
  res.status(204).send();
}

// list project members
export async function listProjectMembers(req: Request<ProjectParam>, res: Response) {
  const members = await projectService.listProjectMembers(
    req.params.workspaceId,
    req.params.projectId,
    req.user!.userId,
    req.workspaceRole!
  );
  res.status(200).json(members);
}

// add project member
export async function addProjectMember(
  req: Request<ProjectParam, unknown, AddProjectMemberInput>,
  res: Response
) {
  const member = await projectService.addProjectMember(
    req.params.workspaceId,
    req.params.projectId,
    req.user!.userId,
    req.body
  );
  res.status(201).json(member);
}

// remove project member
export async function removeProjectMember(req: Request<ProjectMemberParam>, res: Response) {
  await projectService.removeProjectMember(
    req.params.workspaceId,
    req.params.projectId,
    req.user!.userId,
    req.workspaceRole!,
    req.params.userId
  );
  res.status(204).send();
}

// list labels
export async function listLabels(req: Request<ProjectParam>, res: Response) {
  const labels = await projectService.listLabels(
    req.params.workspaceId,
    req.params.projectId,
    req.user!.userId,
    req.workspaceRole!
  );
  res.status(200).json(labels);
}

// create label
export async function createLabel(
  req: Request<ProjectParam, unknown, CreateLabelInput>,
  res: Response
) {
  const label = await projectService.createLabel(req.params.workspaceId, req.params.projectId, req.body);
  res.status(201).json(label);
}

// update label
export async function updateLabel(
  req: Request<LabelParam, unknown, UpdateLabelInput>,
  res: Response
) {
  const label = await projectService.updateLabel(
    req.params.workspaceId,
    req.params.projectId,
    req.params.labelId,
    req.body
  );
  res.status(200).json(label);
}

// delete label
export async function deleteLabel(req: Request<LabelParam>, res: Response) {
  await projectService.deleteLabel(req.params.workspaceId, req.params.projectId, req.params.labelId);
  res.status(204).send();
}

// create column
export async function createColumn(
  req: Request<ProjectParam, unknown, CreateColumnInput>,
  res: Response
) {
  const column = await projectService.createColumn(req.params.workspaceId, req.params.projectId, req.body);
  res.status(201).json(column);
}

// update column
export async function updateColumn(
  req: Request<ColumnParam, unknown, UpdateColumnInput>,
  res: Response
) {
  const column = await projectService.updateColumn(
    req.params.workspaceId,
    req.params.projectId,
    req.params.columnId,
    req.body
  );
  res.status(200).json(column);
}

// reorder columns
export async function reorderColumns(
  req: Request<ProjectParam, unknown, ReorderColumnsInput>,
  res: Response
) {
  const columns = await projectService.reorderColumns(
    req.params.workspaceId,
    req.params.projectId,
    req.body
  );
  res.status(200).json(columns);
}

// delete column
export async function deleteColumn(req: Request<ColumnParam>, res: Response) {
  await projectService.deleteColumn(req.params.workspaceId, req.params.projectId, req.params.columnId);
  res.status(204).send();
}