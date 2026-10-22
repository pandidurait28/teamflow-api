import { RequestHandler } from "express";
import { WorkspaceRole } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";

export function requireRole(...allowedRoles: WorkspaceRole[]): RequestHandler {
  return async (req, _res, next) => {
    try {
      const workspaceId = req.params["workspaceId"] as string | undefined;
      const userId = req.user?.userId;

      if (!userId) {
        return next(ApiError.unauthorized("UNAUTHORIZED", "Authentication required"));
      }

      if (!workspaceId) {
        // this middleware was mounted on a route without :workspaceId
        return next(
          ApiError.badRequest(
            "MISSING_WORKSPACE_ID",
            "workspaceId is required in route params"
          )
        );
      }

      const member = await prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
        select: { role: true },
      });

      if (!member) {
        return next(
          ApiError.forbidden(
            "NOT_A_MEMBER",
            "You are not a member of this workspace"
          )
        );
      }

      if (allowedRoles.length > 0 && !allowedRoles.includes(member.role)) {
        return next(
          ApiError.forbidden(
            "INSUFFICIENT_ROLE",
            `This action requires one of: ${allowedRoles.join(", ")}`
          )
        );
      }

      req.workspaceRole = member.role;
      next();
    } catch (err) {
      next(err);
    }
  };
}
