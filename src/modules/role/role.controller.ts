import { Request, Response } from "express";
import * as roleService from "@/modules/role/role.service";
import {
  CreateRoleInput,
  DeleteRoleQuery,
  RoleParam,
  SetRolePermissionsInput,
  UpdateRoleInput,
} from "@/modules/role/role.schema";

type WorkspaceParam = { workspaceId: string };

export async function listPermissions(_req: Request<WorkspaceParam>, res: Response) {
  res.status(200).json(roleService.listPermissions());
}

export async function listRoles(req: Request<WorkspaceParam>, res: Response) {
  res.status(200).json(await roleService.listRoles(req.params.workspaceId));
}

export async function getRole(req: Request<RoleParam>, res: Response) {
  res.status(200).json(await roleService.getRole(req.params.workspaceId, req.params.roleId));
}

export async function createRole(
  req: Request<WorkspaceParam, unknown, CreateRoleInput>,
  res: Response
) {
  const role = await roleService.createRole(req.params.workspaceId, req.access!, req.body);
  res.status(201).json(role);
}

export async function updateRole(
  req: Request<RoleParam, unknown, UpdateRoleInput>,
  res: Response
) {
  const role = await roleService.updateRole(
    req.params.workspaceId,
    req.params.roleId,
    req.access!,
    req.body
  );
  res.status(200).json(role);
}

export async function setRolePermissions(
  req: Request<RoleParam, unknown, SetRolePermissionsInput>,
  res: Response
) {
  const role = await roleService.setRolePermissions(
    req.params.workspaceId,
    req.params.roleId,
    req.access!,
    req.body
  );
  res.status(200).json(role);
}

export async function setDefaultRole(req: Request<RoleParam>, res: Response) {
  const role = await roleService.setDefaultRole(req.params.workspaceId, req.params.roleId);
  res.status(200).json(role);
}

export async function deleteRole(req: Request<RoleParam>, res: Response) {
  const { reassignTo } = req.query as unknown as DeleteRoleQuery;
  await roleService.deleteRole(
    req.params.workspaceId,
    req.params.roleId,
    req.access!,
    reassignTo
  );
  res.status(204).send();
}