import { RequestHandler } from "express";
import { ApiError } from "@/utils/ApiError";
import { loadAccess } from "@/modules/rbac/access";
import type { PermissionKey } from "@/modules/rbac/permissions.registry";

function guard(keys: PermissionKey[]): RequestHandler {
  return async (req, _res, next) => {
    try {
      const workspaceId = req.params["workspaceId"] as string | undefined;
      const userId = req.user?.userId;

      if (!userId) {
        return next(ApiError.unauthorized("UNAUTHORIZED", "Authentication required"));
      }
      if (!workspaceId) {
        return next(
          ApiError.badRequest("MISSING_WORKSPACE_ID", "workspaceId is required in route params")
        );
      }

      const access = await loadAccess(workspaceId, userId);
      if (!access) {
        return next(
          ApiError.forbidden("NOT_A_MEMBER", "You are not a member of this workspace")
        );
      }

      const missing = keys.filter((k) => !access.isOwner && !access.permissions.has(k));
      if (missing.length > 0) {
        return next(
          ApiError.forbidden("MISSING_PERMISSION", `Missing permission: ${missing.join(", ")}`)
        );
      }

      req.access = access;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireMember = (): RequestHandler => guard([]);
export const requirePermission = (...keys: PermissionKey[]): RequestHandler => guard(keys);