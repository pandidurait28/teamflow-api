import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requirePermission } from "@/middleware/requirePermission";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import { P } from "@/modules/rbac/permissions.registry";
import * as c from "@/modules/role/role.controller";
import { workspaceIdParamSchema } from "@/modules/workspace/workspace.schema";
import {
  createRoleSchema,
  updateRoleSchema,
  setRolePermissionsSchema,
  deleteRoleQuerySchema,
  roleParamSchema,
} from "@/modules/role/role.schema";

const router = Router({ mergeParams: true });

router.use(authenticate);

router.get(
  "/permissions",
  validate(workspaceIdParamSchema, "params"),
  requirePermission(P.roleRead),
  asyncHandler(c.listPermissions)
);

router.get(
  "/",
  validate(workspaceIdParamSchema, "params"),
  requirePermission(P.roleRead),
  asyncHandler(c.listRoles)
);

router.post(
  "/",
  validate({ params: workspaceIdParamSchema, body: createRoleSchema }),
  requirePermission(P.roleCreate),
  asyncHandler(c.createRole)
);

router.get(
  "/:roleId",
  validate(roleParamSchema, "params"),
  requirePermission(P.roleRead),
  asyncHandler(c.getRole)
);

router.patch(
  "/:roleId",
  validate({ params: roleParamSchema, body: updateRoleSchema }),
  requirePermission(P.roleUpdate),
  asyncHandler(c.updateRole)
);

router.put(
  "/:roleId/permissions",
  validate({ params: roleParamSchema, body: setRolePermissionsSchema }),
  requirePermission(P.roleUpdate),
  asyncHandler(c.setRolePermissions)
);

router.post(
  "/:roleId/default",
  validate(roleParamSchema, "params"),
  requirePermission(P.roleUpdate),
  asyncHandler(c.setDefaultRole)
);

router.delete(
  "/:roleId",
  validate({ params: roleParamSchema, query: deleteRoleQuerySchema }),
  requirePermission(P.roleDelete),
  asyncHandler(c.deleteRole)
);

export default router;