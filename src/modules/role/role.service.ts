import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { Access, assertHoldsAll, keysOf, roleKeysSelect } from "@/modules/rbac/access";
import { PERMISSION_CATALOG } from "@/modules/rbac/permissions.registry";
import {
  CreateRoleInput,
  SetRolePermissionsInput,
  UpdateRoleInput,
} from "@/modules/role/role.schema";

const roleSelect = {
  roleId: true,
  name: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  ...roleKeysSelect,
  _count: { select: { members: true } },
} satisfies Prisma.RoleSelect;

type RoleRow = Prisma.RoleGetPayload<{ select: typeof roleSelect }>;

export interface RoleView {
  roleId: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  memberCount: number;
  permissionKeys: string[];
  createdAt: Date;
  updatedAt: Date;
}

function toView(role: RoleRow, defaultRoleId: string | null): RoleView {
  return {
    roleId: role.roleId,
    name: role.name,
    description: role.description,
    isDefault: role.roleId === defaultRoleId,
    memberCount: role._count.members,
    permissionKeys: keysOf(role).sort(),
    createdAt: role.createdAt,
    updatedAt: role.updatedAt,
  };
}

async function getDefaultRoleId(workspaceId: string): Promise<string | null> {
  const ws = await prisma.workspace.findUnique({
    where: { workspaceId },
    select: { defaultRoleId: true },
  });
  if (!ws) throw ApiError.notFound("WORKSPACE_NOT_FOUND", "Workspace not found");
  return ws.defaultRoleId;
}

async function findRole(workspaceId: string, roleId: string): Promise<RoleRow> {
  const role = await prisma.role.findFirst({
    where: { roleId, workspaceId },
    select: roleSelect,
  });
  if (!role) throw ApiError.notFound("ROLE_NOT_FOUND", "Role not found");
  return role;
}

async function assertNameFree(workspaceId: string, name: string, excludeRoleId?: string) {
  const clash = await prisma.role.findFirst({
    where: {
      workspaceId,
      name: { equals: name, mode: "insensitive" },
      ...(excludeRoleId ? { NOT: { roleId: excludeRoleId } } : {}),
    },
    select: { roleId: true },
  });
  if (clash) {
    throw ApiError.conflict("ROLE_NAME_TAKEN", "A role with this name already exists");
  }
}

async function resolveGrants(keys: string[]): Promise<{ permissionId: string }[]> {
  if (keys.length === 0) return [];
  const rows = await prisma.permission.findMany({
    where: { key: { in: keys } },
    select: { permissionId: true, key: true },
  });
  const known = new Set(rows.map((r) => r.key));
  const unknown = keys.filter((k) => !known.has(k));
  if (unknown.length > 0) {
    throw ApiError.unprocessable("UNKNOWN_PERMISSION", `Unknown permission: ${unknown.join(", ")}`, {
      permissionKeys: unknown.join(", "),
    });
  }
  return rows.map((r) => ({ permissionId: r.permissionId }));
}

function isUniqueError(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

export function listPermissions() {
  const groups = new Map<
    string,
    { key: string; action: string; description: string }[]
  >();
  for (const p of PERMISSION_CATALOG) {
    const list = groups.get(p.resource) ?? [];
    list.push({ key: p.key, action: p.action, description: p.description });
    groups.set(p.resource, list);
  }
  return [...groups.entries()].map(([resource, permissions]) => ({ resource, permissions }));
}

export async function listRoles(workspaceId: string): Promise<RoleView[]> {
  const [defaultRoleId, roles] = await Promise.all([
    getDefaultRoleId(workspaceId),
    prisma.role.findMany({ where: { workspaceId }, orderBy: { name: "asc" }, select: roleSelect }),
  ]);
  return roles.map((r) => toView(r, defaultRoleId));
}

export async function getRole(workspaceId: string, roleId: string): Promise<RoleView> {
  const [defaultRoleId, role] = await Promise.all([
    getDefaultRoleId(workspaceId),
    findRole(workspaceId, roleId),
  ]);
  return toView(role, defaultRoleId);
}

export async function createRole(
  workspaceId: string,
  access: Access,
  input: CreateRoleInput
): Promise<RoleView> {
  let keys = input.permissionKeys;
  if (!keys && input.copyFromRoleId) {
    keys = keysOf(await findRole(workspaceId, input.copyFromRoleId));
  }
  keys ??= [];

  assertHoldsAll(access, keys, "You can only give a role permissions you have yourself");
  await assertNameFree(workspaceId, input.name);
  const grants = await resolveGrants(keys);

  try {
    const role = await prisma.role.create({
      data: {
        workspaceId,
        name: input.name,
        description: input.description || null,
        permissions: { create: grants },
      },
      select: roleSelect,
    });
    return toView(role, await getDefaultRoleId(workspaceId));
  } catch (err) {
    if (isUniqueError(err)) {
      throw ApiError.conflict("ROLE_NAME_TAKEN", "A role with this name already exists");
    }
    throw err;
  }
}

export async function updateRole(
  workspaceId: string,
  roleId: string,
  access: Access,
  input: UpdateRoleInput
): Promise<RoleView> {
  const existing = await findRole(workspaceId, roleId);
  assertHoldsAll(access, keysOf(existing), "You can't edit a role that has permissions you don't have");

  if (input.name !== undefined && input.name !== existing.name) {
    await assertNameFree(workspaceId, input.name, roleId);
  }

  try {
    const role = await prisma.role.update({
      where: { roleId },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description || null }),
      },
      select: roleSelect,
    });
    return toView(role, await getDefaultRoleId(workspaceId));
  } catch (err) {
    if (isUniqueError(err)) {
      throw ApiError.conflict("ROLE_NAME_TAKEN", "A role with this name already exists");
    }
    throw err;
  }
}

export async function setRolePermissions(
  workspaceId: string,
  roleId: string,
  access: Access,
  input: SetRolePermissionsInput
): Promise<RoleView> {
  const existing = await findRole(workspaceId, roleId);
  assertHoldsAll(access, keysOf(existing), "You can't edit a role that has permissions you don't have");
  assertHoldsAll(access, input.permissionKeys, "You can only give a role permissions you have yourself");
  const grants = await resolveGrants(input.permissionKeys);

  await prisma.$transaction([
    prisma.rolePermission.deleteMany({ where: { roleId } }),
    prisma.rolePermission.createMany({
      data: grants.map((g) => ({ roleId, permissionId: g.permissionId })),
    }),
    prisma.role.update({ where: { roleId }, data: { updatedAt: new Date() } }),
  ]);

  return getRole(workspaceId, roleId);
}

export async function setDefaultRole(
  workspaceId: string,
  roleId: string
): Promise<RoleView> {
  await findRole(workspaceId, roleId);
  await prisma.workspace.update({ where: { workspaceId }, data: { defaultRoleId: roleId } });
  return getRole(workspaceId, roleId);
}

export async function deleteRole(
  workspaceId: string,
  roleId: string,
  access: Access,
  reassignTo?: string
): Promise<void> {
  const [role, defaultRoleId] = await Promise.all([
    findRole(workspaceId, roleId),
    getDefaultRoleId(workspaceId),
  ]);
  assertHoldsAll(access, keysOf(role), "You can't delete a role that has permissions you don't have");

  if (roleId === defaultRoleId) {
    throw ApiError.conflict(
      "CANNOT_DELETE_DEFAULT_ROLE",
      "This is the default role. Make another role the default first."
    );
  }
  if (reassignTo === roleId) {
    throw ApiError.badRequest("INVALID_REASSIGN_TARGET", "reassignTo must be a different role");
  }

  const pendingInvites = await prisma.invite.count({
    where: { roleId, status: "PENDING", expiresAt: { gt: new Date() } },
  });
  const inUse = role._count.members + pendingInvites;

  if (inUse > 0 && !reassignTo) {
    throw ApiError.conflict(
      "ROLE_IN_USE",
      `${role._count.members} member(s) and ${pendingInvites} pending invite(s) use this role. Pass reassignTo to move them to another role.`
    );
  }

  const targetId = reassignTo ?? defaultRoleId;
  if (!targetId) {
    throw ApiError.conflict("NO_DEFAULT_ROLE", "Set a default role before deleting roles");
  }
  const target = await findRole(workspaceId, targetId);
  assertHoldsAll(access, keysOf(target), "You can only move people to a role whose permissions you have");

  await prisma.$transaction([
    prisma.workspaceMember.updateMany({
      where: { roleId },
      data: { roleId: targetId, assignedBy: access.userId },
    }),
    prisma.invite.updateMany({ where: { roleId }, data: { roleId: targetId } }),
    prisma.role.delete({ where: { roleId } }),
  ]);
}