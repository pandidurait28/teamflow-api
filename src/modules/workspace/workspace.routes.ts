import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requireMember, requirePermission } from "@/middleware/requirePermission";
import { P } from "@/modules/rbac/permissions.registry";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as c from "@/modules/workspace/workspace.controller";
import {
  createWorkspaceSchema,
  updateWorkspaceSchema,
  inviteMemberSchema,
  acceptInviteSchema,
  myInviteParamSchema,
  changeRoleSchema,
  slugAvailableQuerySchema,
  invitePreviewQuerySchema,
  workspaceIdParamSchema,
  memberParamSchema,
  inviteParamSchema,
} from "@/modules/workspace/workspace.schema";

const router = Router();

// public, so it has to be declared before router.use(authenticate)
router.get(
  "/invites/preview",
  validate(invitePreviewQuerySchema, "query"),
  asyncHandler(c.invitePreview)
);

router.use(authenticate);

router.get(
  "/slug-available",
  validate(slugAvailableQuerySchema, "query"),
  asyncHandler(c.slugAvailable)
);

router.post(
  "/",
  validate(createWorkspaceSchema),
  asyncHandler(c.createWorkspace)
);

router.get("/", asyncHandler(c.listMyWorkspaces));

router.get("/invites/mine", asyncHandler(c.listMyInvites));

router.post(
  "/invites/:inviteId/accept",
  validate(myInviteParamSchema, "params"),
  asyncHandler(c.acceptInviteById)
);

// declared before /:workspaceId so the param route doesn't swallow it
router.post(
  "/invites/accept",
  validate(acceptInviteSchema),
  asyncHandler(c.acceptInvite)
);

router.get(
  "/:workspaceId",
  validate(workspaceIdParamSchema, "params"),
  requireMember(),
  asyncHandler(c.getWorkspace)
);

router.patch(
  "/:workspaceId",
  validate({ params: workspaceIdParamSchema, body: updateWorkspaceSchema }),
  requirePermission(P.workspaceUpdate),
  asyncHandler(c.updateWorkspace)
);

router.get(
  "/:workspaceId/members",
  validate(workspaceIdParamSchema, "params"),
  requirePermission(P.memberRead),
  asyncHandler(c.listMembers)
);

router.delete(
  "/:workspaceId/members/:userId",
  validate(memberParamSchema, "params"),
  requireMember(),
  asyncHandler(c.removeMember)
);

router.get(
  "/:workspaceId/invites",
  validate(workspaceIdParamSchema, "params"),
  requirePermission(P.inviteRead),
  asyncHandler(c.listInvites)
);

router.delete(
  "/:workspaceId/invites/:inviteId",
  validate(inviteParamSchema, "params"),
  requirePermission(P.inviteRevoke),
  asyncHandler(c.revokeInvite)
);

router.post(
  "/:workspaceId/invites/:inviteId/resend",
  validate(inviteParamSchema, "params"),
  requirePermission(P.inviteCreate),
  asyncHandler(c.resendInvite)
);

router.post(
  "/:workspaceId/invites",
  validate({ params: workspaceIdParamSchema, body: inviteMemberSchema }),
  requirePermission(P.inviteCreate),
  asyncHandler(c.inviteMember)
);

router.patch(
  "/:workspaceId/members/:userId/role",
  validate({ params: memberParamSchema, body: changeRoleSchema }),
  requirePermission(P.memberUpdateRole),
  asyncHandler(c.changeMemberRole)
);

export default router;