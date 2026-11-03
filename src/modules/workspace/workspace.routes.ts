import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requireRole } from "@/middleware/requireRole";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as c from "@/modules/workspace/workspace.controller";
import {
  createWorkspaceSchema,
  updateWorkspaceSchema,
  inviteMemberSchema,
  acceptInviteSchema,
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
  requireRole(),
  asyncHandler(c.getWorkspace)
);

// D. PATCH /workspaces/:workspaceId — update workspace (SUPER_ADMIN)
router.patch(
  "/:workspaceId",
  validate({ params: workspaceIdParamSchema, body: updateWorkspaceSchema }),
  requireRole("SUPER_ADMIN"),
  asyncHandler(c.updateWorkspace)
);

// E. GET /workspaces/:workspaceId/members — list members (any member)
router.get(
  "/:workspaceId/members",
  validate(workspaceIdParamSchema, "params"),
  requireRole(),
  asyncHandler(c.listMembers)
);

// F. DELETE /workspaces/:workspaceId/members/:userId — remove member
router.delete(
  "/:workspaceId/members/:userId",
  validate(memberParamSchema, "params"),
  requireRole(),
  asyncHandler(c.removeMember)
);

// G. GET /workspaces/:workspaceId/invites — list pending invites (SUPER_ADMIN, MANAGER)
router.get(
  "/:workspaceId/invites",
  validate(workspaceIdParamSchema, "params"),
  requireRole("SUPER_ADMIN", "MANAGER"),
  asyncHandler(c.listInvites)
);

// H. DELETE /workspaces/:workspaceId/invites/:inviteId — revoke invite (SUPER_ADMIN, MANAGER)
router.delete(
  "/:workspaceId/invites/:inviteId",
  validate(inviteParamSchema, "params"),
  requireRole("SUPER_ADMIN", "MANAGER"),
  asyncHandler(c.revokeInvite)
);

// I. POST /workspaces/:workspaceId/invites/:inviteId/resend — resend (SUPER_ADMIN, MANAGER)
router.post(
  "/:workspaceId/invites/:inviteId/resend",
  validate(inviteParamSchema, "params"),
  requireRole("SUPER_ADMIN", "MANAGER"),
  asyncHandler(c.resendInvite)
);

// POST /workspaces/:workspaceId/invites — invite member (SUPER_ADMIN, MANAGER)
router.post(
  "/:workspaceId/invites",
  validate({ params: workspaceIdParamSchema, body: inviteMemberSchema }),
  requireRole("SUPER_ADMIN", "MANAGER"),
  asyncHandler(c.inviteMember)
);

// PATCH /workspaces/:workspaceId/members/:userId/role — change role (SUPER_ADMIN)
router.patch(
  "/:workspaceId/members/:userId/role",
  validate({ params: memberParamSchema, body: changeRoleSchema }),
  requireRole("SUPER_ADMIN"),
  asyncHandler(c.changeMemberRole)
);

export default router;
