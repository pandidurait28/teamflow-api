import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { PERMISSION_CATALOG } from "@/modules/rbac/permissions.registry";
import { ROLE_TEMPLATES } from "@/modules/rbac/role-templates";

export async function syncPermissionCatalog(): Promise<void> {
  await prisma.$transaction([
    ...PERMISSION_CATALOG.map((p) =>
      prisma.permission.upsert({
        where: { key: p.key },
        create: { key: p.key, resource: p.resource, action: p.action, description: p.description },
        update: { resource: p.resource, action: p.action, description: p.description },
      })
    ),
    prisma.permission.deleteMany({
      where: { key: { notIn: PERMISSION_CATALOG.map((p) => p.key) } },
    }),
  ]);
}

export async function listCatalogKeys(
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<string[]> {
  const rows = await db.permission.findMany({ select: { key: true } });
  return rows.map((r) => r.key);
}

export interface SeededRoles {
  roleIdByTemplate: Record<string, string>;
  creatorRoleId: string;
  defaultRoleId: string;
}

export async function createWorkspaceRoles(
  tx: Prisma.TransactionClient,
  workspaceId: string
): Promise<SeededRoles> {
  const permissions = await tx.permission.findMany({
    select: { permissionId: true, key: true },
  });
  const idByKey = new Map(permissions.map((p) => [p.key, p.permissionId]));

  const roleIdByTemplate: Record<string, string> = {};
  let creatorRoleId: string | undefined;
  let defaultRoleId: string | undefined;

  for (const tpl of ROLE_TEMPLATES) {
    const grants = tpl.permissions.map((key) => {
      const permissionId = idByKey.get(key);
      if (!permissionId) {
        throw new Error(`Permission "${key}" is not in the database, run syncPermissionCatalog() first`);
      }
      return { permissionId };
    });

    const role = await tx.role.create({
      data: {
        workspaceId,
        name: tpl.name,
        description: tpl.description,
        permissions: { create: grants },
      },
      select: { roleId: true },
    });

    roleIdByTemplate[tpl.id] = role.roleId;
    if (tpl.assignToCreator) creatorRoleId = role.roleId;
    if (tpl.isDefault) defaultRoleId = role.roleId;
  }

  if (!creatorRoleId || !defaultRoleId) {
    throw new Error("ROLE_TEMPLATES must mark one template assignToCreator and one isDefault");
  }

  await tx.workspace.update({ where: { workspaceId }, data: { defaultRoleId } });

  return { roleIdByTemplate, creatorRoleId, defaultRoleId };
}