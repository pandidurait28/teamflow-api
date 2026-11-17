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

// ════════════════════════════════════════════════════════════════════════════
// PUBLIC routes — declare these before router.use(authenticate), otherwise
// the auth check will block them
// ════════════════════════════════════════════════════════════════════════════

// B. GET /workspaces/invites/preview?token=
router.get(
  "/invites/preview",
  validate(invitePreviewQuerySchema, "query"),
  asyncHandler(c.invitePreview)
);

// ════════════════════════════════════════════════════════════════════════════
// AUTHENTICATED routes
// ════════════════════════════════════════════════════════════════════════════

router.use(authenticate);

// A. GET /workspaces/slug-available?slug=
router.get(
  "/slug-available",
  validate(slugAvailableQuerySchema, "query"),
  asyncHandler(c.slugAvailable)
);

// POST /workspaces — create
router.post(
  "/",
  validate(createWorkspaceSchema),
  asyncHandler(c.createWorkspace)
);

// GET /workspaces — list mine
router.get("/", asyncHandler(c.listMyWorkspaces));

// GET /workspaces/invites/mine — pending invites for my email
router.get("/invites/mine", asyncHandler(c.listMyInvites));

// POST /workspaces/invites/:inviteId/accept — join from that list, no token
router.post(
  "/invites/:inviteId/accept",
  validate(myInviteParamSchema, "params"),
  asyncHandler(c.acceptInviteById)
);

// POST /workspaces/invites/accept — kept above /:workspaceId so it doesn't
// get swallowed by the dynamic param route
router.post(
  "/invites/accept",
  validate(acceptInviteSchema),
  asyncHandler(c.acceptInvite)
);

// ── /:workspaceId routes ─────────────────────────────────────────────────────

// C. GET /workspaces/:workspaceId — get single workspace (any member)
router.get(
  "/:workspaceId",
  validate(workspaceIdParamSchema, "params"),
  requireMember(),
  asyncHandler(c.getWorkspace)
);

// D. PATCH /workspaces/:workspaceId — update workspace
router.patch(
  "/:workspaceId",
  validate({ params: workspaceIdParamSchema, body: updateWorkspaceSchema }),
  requirePermission(P.workspaceUpdate),
  asyncHandler(c.updateWorkspace)
);

// E. GET /workspaces/:workspaceId/members — list members (any member)
router.get(
  "/:workspaceId/members",
  validate(workspaceIdParamSchema, "params"),
  requirePermission(P.memberRead),
  asyncHandler(c.listMembers)
);

// F. DELETE /workspaces/:workspaceId/members/:userId — remove member
router.delete(
  "/:workspaceId/members/:userId",
  validate(memberParamSchema, "params"),
  requireMember(),
  asyncHandler(c.removeMember)
);

// G. GET /workspaces/:workspaceId/invites — list pending invites
router.get(
  "/:workspaceId/invites",
  validate(workspaceIdParamSchema, "params"),
  requirePermission(P.inviteRead),
  asyncHandler(c.listInvites)
);

// H. DELETE /workspaces/:workspaceId/invites/:inviteId — revoke invite
router.delete(
  "/:workspaceId/invites/:inviteId",
  validate(inviteParamSchema, "params"),
  requirePermission(P.inviteRevoke),
  asyncHandler(c.revokeInvite)
);

// I. POST /workspaces/:workspaceId/invites/:inviteId/resend — resend
router.post(
  "/:workspaceId/invites/:inviteId/resend",
  validate(inviteParamSchema, "params"),
  requirePermission(P.inviteCreate),
  asyncHandler(c.resendInvite)
);

// POST /workspaces/:workspaceId/invites — invite member
router.post(
  "/:workspaceId/invites",
  validate({ params: workspaceIdParamSchema, body: inviteMemberSchema }),
  requirePermission(P.inviteCreate),
  asyncHandler(c.inviteMember)
);

// PATCH /workspaces/:workspaceId/members/:userId/role — change role
router.patch(
  "/:workspaceId/members/:userId/role",
  validate({ params: memberParamSchema, body: changeRoleSchema }),
  requirePermission(P.memberUpdateRole),
  asyncHandler(c.changeMemberRole)
);

export default router;