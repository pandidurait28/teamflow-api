import { z } from "zod";

const roleName = z
  .string()
  .trim()
  .min(1, "Role name is required")
  .max(100, "Role name must be at most 100 characters");

const roleDescription = z
  .string()
  .trim()
  .max(500, "Description must be at most 500 characters");

const permissionKeys = z
  .array(z.string().trim().min(1).max(100))
  .max(200)
  .transform((keys) => [...new Set(keys)]);

export const createRoleSchema = z.object({
  name: roleName,
  description: roleDescription.optional(),
  permissionKeys: permissionKeys.optional(),
  copyFromRoleId: z.string().uuid("copyFromRoleId must be a UUID").optional(),
});
export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z
  .object({
    name: roleName.optional(),
    description: roleDescription.nullable().optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field (name, description) must be provided",
  });
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

export const setRolePermissionsSchema = z.object({
  permissionKeys,
});
export type SetRolePermissionsInput = z.infer<typeof setRolePermissionsSchema>;

export const deleteRoleQuerySchema = z.object({
  reassignTo: z.string().uuid("reassignTo must be a UUID").optional(),
});
export type DeleteRoleQuery = z.infer<typeof deleteRoleQuerySchema>;

export const roleParamSchema = z.object({
  workspaceId: z.string().uuid("workspaceId must be a UUID"),
  roleId: z.string().uuid("roleId must be a UUID"),
});
export type RoleParam = z.infer<typeof roleParamSchema>;