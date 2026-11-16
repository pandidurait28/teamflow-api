import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import type { PermissionKey } from "@/modules/rbac/permissions.registry";

export interface Access {
  workspaceId: string;
  userId: string;
  roleId: string;
  roleName: string;
  isOwner: boolean;
  permissions: ReadonlySet<string>;
}

export const roleKeysSelect = {
  permissions: { select: { permission: { select: { key: true } } } },
} satisfies Prisma.RoleSelect;

export function keysOf(role: {
  permissions: { permission: { key: string } }[];
}): string[] {
  return role.permissions.map((rp) => rp.permission.key);
}

export async function loadAccess(
  workspaceId: string,
  userId: string
): Promise<Access | null> {
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: {
      roleId: true,
      workspace: { select: { ownerId: true } },
      role: { select: { name: true, ...roleKeysSelect } },
    },
  });
  if (!member) return null;

  return {
    workspaceId,
    userId,
    roleId: member.roleId,
    roleName: member.role.name,
    isOwner: member.workspace.ownerId === userId,
    permissions: new Set(keysOf(member.role)),
  };
}

export function can(access: Access, key: PermissionKey): boolean {
  return access.isOwner || access.permissions.has(key);
}

export function holdsAll(access: Access, keys: readonly string[]): boolean {
  return access.isOwner || keys.every((k) => access.permissions.has(k));
}

export function assertHoldsAll(
  access: Access,
  keys: readonly string[],
  message: string
): void {
  if (!holdsAll(access, keys)) {
    throw ApiError.forbidden("CANNOT_EXCEED_OWN_PERMISSIONS", message);
  }
}