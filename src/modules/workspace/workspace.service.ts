import { randomBytes, createHash } from "crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { sendMail } from "@/lib/mail";
import { env } from "@/config/env";
import { WorkspaceRole } from "@/generated/prisma/client";
import { canAssignRole } from "@/modules/workspace/workspace.permissions";
import { RESERVED_SLUGS } from "@/modules/workspace/workspace.schema";
import {
  CreateWorkspaceInput,
  UpdateWorkspaceInput,
  InviteMemberInput,
  AcceptInviteInput,
  ChangeRoleInput,
} from "@/modules/workspace/workspace.schema";

export const INVITE_EXPIRY_HOURS = 48;

// ── Helpers ───────────────────────────────────────────────────────────────────

function generateRawTokenWithHash() {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  return { rawToken, tokenHash };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

function inviteEmailHtml(workspaceName: string, role: WorkspaceRole, inviteUrl: string): string {
  const safeName = escapeHtml(workspaceName);
  return `
    <p>You've been invited to join <strong>${safeName}</strong> on TeamFlow.</p>
    <p>Your role will be: <strong>${role}</strong></p>
    <p>
      <a href="${inviteUrl}" style="
        display: inline-block;
        padding: 12px 24px;
        background: #6366f1;
        color: #fff;
        border-radius: 6px;
        text-decoration: none;
        font-weight: 600;
      ">
        Accept Invitation
      </a>
    </p>
    <p>This link expires in ${INVITE_EXPIRY_HOURS} hours.</p>
  `;
}

// ── WorkspaceMembership mapper ────────────────────────────────────────────────

export type WorkspaceMembership = {
  workspaceId: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  timezone: string;
  ownerId: string;
  createdAt: Date;
  role: WorkspaceRole;
  joinedAt: Date;
};

type WorkspaceRow = {
  workspaceId: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  timezone: string;
  ownerId: string;
  createdAt: Date;
};

export function toWorkspaceMembership(
  workspace: WorkspaceRow,
  role: WorkspaceRole,
  joinedAt: Date
): WorkspaceMembership {
  return {
    workspaceId: workspace.workspaceId,
    name: workspace.name,
    slug: workspace.slug,
    logoUrl: workspace.logoUrl,
    timezone: workspace.timezone,
    ownerId: workspace.ownerId,
    createdAt: workspace.createdAt,
    role,
    joinedAt,
  };
}

// ── Slug availability ─────────────────────────────────────────────────────────

export async function checkSlugAvailable(
  slug: string
): Promise<{ available: boolean; reason?: "TAKEN" | "RESERVED" | "INVALID" }> {
  // Validate shape
  const valid = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 2 && slug.length <= 50;
  if (!valid) return { available: false, reason: "INVALID" };

  if (RESERVED_SLUGS.has(slug)) return { available: false, reason: "RESERVED" };

  const taken = await prisma.workspace.findUnique({
    where: { slug },
    select: { workspaceId: true },
  });

  if (taken) return { available: false, reason: "TAKEN" };
  return { available: true };
}

// ── Create Workspace ──────────────────────────────────────────────────────────

export async function createWorkspace(
  ownerId: string,
  input: CreateWorkspaceInput
): Promise<WorkspaceMembership> {
  // check slug first so we give a readable error; P2002 below is just a safety net
  const slugTaken = await prisma.workspace.findUnique({
    where: { slug: input.slug },
    select: { workspaceId: true },
  });
  if (slugTaken) {
    throw ApiError.conflict("SLUG_TAKEN", "This workspace slug is already in use");
  }

  const now = new Date();

  try {
    const workspace = await prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.create({
        data: {
          ownerId,
          name: input.name,
          slug: input.slug,
          logoUrl: input.logoUrl ?? null,
          timezone: input.timezone ?? "UTC",
        },
      });

      await tx.workspaceMember.create({
        data: {
          workspaceId: ws.workspaceId,
          userId: ownerId,
          role: WorkspaceRole.SUPER_ADMIN,
        },
      });

      return ws;
    });

    return toWorkspaceMembership(workspace, WorkspaceRole.SUPER_ADMIN, now);
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw ApiError.conflict("SLUG_TAKEN", "This workspace slug is already in use");
    }
    throw err;
  }
}

// ── List My Workspaces ────────────────────────────────────────────────────────

export async function listMyWorkspaces(userId: string): Promise<WorkspaceMembership[]> {
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId },
    select: {
      role: true,
      joinedAt: true,
      workspace: {
        select: {
          workspaceId: true,
          name: true,
          slug: true,
          logoUrl: true,
          timezone: true,
          createdAt: true,
          ownerId: true,
        },
      },
    },
    orderBy: { joinedAt: "asc" },
  });

  return memberships.map(({ workspace, role, joinedAt }) =>
    toWorkspaceMembership(workspace, role, joinedAt)
  );
}

// ── Get Single Workspace ──────────────────────────────────────────────────────

export async function getWorkspace(
  workspaceId: string,
  userId: string
): Promise<WorkspaceMembership> {
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: {
      role: true,
      joinedAt: true,
      workspace: {
        select: {
          workspaceId: true,
          name: true,
          slug: true,
          logoUrl: true,
          timezone: true,
          createdAt: true,
          ownerId: true,
        },
      },
    },
  });

  if (!member) {
    throw ApiError.notFound("WORKSPACE_NOT_FOUND", "Workspace not found");
  }

  return toWorkspaceMembership(member.workspace, member.role, member.joinedAt);
}

// ── Update Workspace ──────────────────────────────────────────────────────────

export async function updateWorkspace(
  workspaceId: string,
  userId: string,
  input: UpdateWorkspaceInput
): Promise<WorkspaceMembership> {
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: { role: true, joinedAt: true },
  });

  if (!member) {
    throw ApiError.notFound("WORKSPACE_NOT_FOUND", "Workspace not found");
  }

  const updated = await prisma.workspace.update({
    where: { workspaceId },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      // logoUrl: null clears it; undefined = no change
      ...(input.logoUrl !== undefined && { logoUrl: input.logoUrl }),
      ...(input.timezone !== undefined && { timezone: input.timezone }),
    },
  });

  return toWorkspaceMembership(updated, member.role, member.joinedAt);
}

// ── Invite Member ─────────────────────────────────────────────────────────────

export async function inviteMember(
  workspaceId: string,
  invitedBy: string,
  callerRole: WorkspaceRole,
  input: InviteMemberInput
): Promise<{ message: string; inviteId: string; expiresAt: Date; emailSent: boolean }> {
  // don't let someone invite with equal/higher role than themselves
  if (!canAssignRole(callerRole, input.role)) {
    throw ApiError.forbidden(
      "CANNOT_ASSIGN_ROLE",
      "You can't invite someone with a role equal to or higher than your own"
    );
  }

  const workspace = await prisma.workspace.findUnique({
    where: { workspaceId },
    select: { workspaceId: true, name: true },
  });
  if (!workspace) {
    throw ApiError.notFound("WORKSPACE_NOT_FOUND", "Workspace not found");
  }

  // if user already exists, make sure they're not already in this workspace
  const targetUser = await prisma.user.findUnique({
    where: { email: input.email },
    select: { userId: true },
  });
  if (targetUser) {
    const alreadyMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: targetUser.userId } },
      select: { workspaceMemberId: true },
    });
    if (alreadyMember) {
      throw ApiError.conflict("ALREADY_A_MEMBER", "This user is already a member of the workspace");
    }
  }

  const { rawToken, tokenHash } = generateRawTokenWithHash();
  const expiresAt = new Date(Date.now() + INVITE_EXPIRY_HOURS * 60 * 60 * 1000);

  // expire any old pending invite for this email and create a fresh one in same transaction
  const invite = await prisma.$transaction(async (tx) => {
    await tx.invite.updateMany({
      where: { workspaceId, email: input.email, status: "PENDING" },
      data: { status: "EXPIRED" },
    });

    return tx.invite.create({
      data: {
        workspaceId,
        invitedBy,
        email: input.email,
        role: input.role,
        tokenHash,
        status: "PENDING",
        expiresAt,
      },
    });
  });

  const inviteUrl = `${env.FRONTEND_URL}/invites/accept?token=${rawToken}`;
  let emailSent = false;

  try {
    await sendMail({
      to: input.email,
      subject: `You've been invited to ${workspace.name} on TeamFlow`,
      html: inviteEmailHtml(workspace.name, input.role, inviteUrl),
    });
    emailSent = true;
  } catch (err) {
    console.error("Failed to send invite email:", err);
  }

  return {
    message: `Invitation sent to ${input.email}`,
    inviteId: invite.inviteId,
    expiresAt: invite.expiresAt,
    emailSent,
  };
}

// ── Accept Invite ─────────────────────────────────────────────────────────────

export async function acceptInvite(userId: string, input: AcceptInviteInput) {
  const tokenHash = createHash("sha256").update(input.token).digest("hex");

  const invite = await prisma.invite.findUnique({
    where: { tokenHash },
    include: {
      workspace: {
        select: { workspaceId: true, name: true, slug: true, logoUrl: true, timezone: true },
      },
    },
  });

  if (!invite || invite.status !== "PENDING" || invite.expiresAt < new Date()) {
    throw ApiError.badRequest(
      "INVALID_OR_EXPIRED_INVITE",
      "This invitation is invalid or has expired"
    );
  }

  // invite email must match logged-in user's email (case-insensitive)
  const user = await prisma.user.findUnique({
    where: { userId },
    select: { email: true },
  });

  if (!user || user.email.toLowerCase() !== invite.email.toLowerCase()) {
    throw ApiError.forbidden(
      "EMAIL_MISMATCH",
      "This invitation was sent to a different email address"
    );
  }

  // if user is already a member just mark invite accepted and return
  const existingMember = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId } },
  });

  if (existingMember) {
    await prisma.invite.update({
      where: { inviteId: invite.inviteId },
      data: { status: "ACCEPTED" },
    });
    return {
      message: "You are already a member of this workspace",
      workspaceId: invite.workspaceId,
      role: existingMember.role,
      workspace: invite.workspace,
    };
  }

  try {
    const [member] = await prisma.$transaction([
      prisma.workspaceMember.create({
        data: { workspaceId: invite.workspaceId, userId, role: invite.role },
      }),
      prisma.invite.update({
        where: { inviteId: invite.inviteId },
        data: { status: "ACCEPTED" },
      }),
    ]);

    return {
      message: `You've joined ${invite.workspace.name}`,
      workspaceId: invite.workspaceId,
      role: member.role,
      workspace: invite.workspace,
    };
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      // two requests came in at same time, other one already added them
      await prisma.invite.update({
        where: { inviteId: invite.inviteId },
        data: { status: "ACCEPTED" },
      });
      return {
        message: "You are already a member of this workspace",
        workspaceId: invite.workspaceId,
        role: invite.role,
        workspace: invite.workspace,
      };
    }
    throw err;
  }
}

// ── Invite preview (public) ───────────────────────────────────────────────────

export async function getInvitePreview(rawToken: string) {
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");

  const invite = await prisma.invite.findUnique({
    where: { tokenHash },
    select: {
      status: true,
      expiresAt: true,
      email: true,
      role: true,
      workspace: { select: { name: true, logoUrl: true } },
      inviter: { select: { firstName: true, lastName: true } },
    },
  });

  if (!invite || invite.status !== "PENDING" || invite.expiresAt < new Date()) {
    throw ApiError.badRequest(
      "INVALID_OR_EXPIRED_INVITE",
      "This invitation is invalid or has expired"
    );
  }

  return {
    workspaceName: invite.workspace.name,
    workspaceLogoUrl: invite.workspace.logoUrl,
    email: invite.email,
    role: invite.role,
    invitedByName: `${invite.inviter.firstName}${invite.inviter.lastName ? ` ${invite.inviter.lastName}` : ""}`,
    expiresAt: invite.expiresAt,
  };
}

// ── List Members ──────────────────────────────────────────────────────────────

export async function listMembers(workspaceId: string) {
  const workspace = await prisma.workspace.findUnique({
    where: { workspaceId },
    select: { ownerId: true },
  });

  if (!workspace) {
    throw ApiError.notFound("WORKSPACE_NOT_FOUND", "Workspace not found");
  }

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId },
    select: {
      role: true,
      joinedAt: true,
      user: {
        select: {
          userId: true,
          firstName: true,
          lastName: true,
          email: true,
          avatarUrl: true,
        },
      },
    },
    orderBy: { joinedAt: "asc" },
  });

  return members.map(({ user, role, joinedAt }) => ({
    userId: user.userId,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    avatarUrl: user.avatarUrl,
    role,
    joinedAt,
    isOwner: user.userId === workspace.ownerId,
  }));
}

// ── Remove Member ─────────────────────────────────────────────────────────────

export async function removeMember(
  workspaceId: string,
  callerUserId: string,
  callerRole: WorkspaceRole,
  targetUserId: string
): Promise<void> {
  const workspace = await prisma.workspace.findUnique({
    where: { workspaceId },
    select: { ownerId: true },
  });

  if (!workspace) {
    throw ApiError.notFound("WORKSPACE_NOT_FOUND", "Workspace not found");
  }

  if (targetUserId === workspace.ownerId) {
    throw ApiError.forbidden("CANNOT_REMOVE_OWNER", "The workspace owner cannot be removed");
  }

  // only SUPER_ADMIN or the member themselves can remove
  if (callerUserId !== targetUserId && callerRole !== WorkspaceRole.SUPER_ADMIN) {
    throw ApiError.forbidden(
      "INSUFFICIENT_ROLE",
      "Only a SUPER_ADMIN can remove other members"
    );
  }

  const target = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
  });

  if (!target) {
    throw ApiError.notFound("MEMBER_NOT_FOUND", "This user is not a member of the workspace");
  }

  await prisma.workspaceMember.delete({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
  });
}

// ── Change Member Role ────────────────────────────────────────────────────────

export async function changeMemberRole(
  workspaceId: string,
  callerUserId: string,
  targetUserId: string,
  input: ChangeRoleInput
) {
  if (callerUserId === targetUserId) {
    throw ApiError.badRequest("CANNOT_CHANGE_OWN_ROLE", "You cannot change your own role");
  }

  const targetMember = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
  });

  if (!targetMember) {
    throw ApiError.notFound("MEMBER_NOT_FOUND", "This user is not a member of the workspace");
  }

  const workspace = await prisma.workspace.findUnique({
    where: { workspaceId },
    select: { ownerId: true },
  });

  if (workspace?.ownerId === targetUserId && input.role !== WorkspaceRole.SUPER_ADMIN) {
    throw ApiError.forbidden("CANNOT_DEMOTE_OWNER", "The workspace owner's role cannot be changed");
  }

  const updated = await prisma.workspaceMember.update({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    data: { role: input.role },
    select: {
      workspaceMemberId: true,
      userId: true,
      role: true,
      user: { select: { firstName: true, lastName: true, email: true } },
    },
  });

  return updated;
}

// ── List Pending Invites ──────────────────────────────────────────────────────

export async function listInvites(workspaceId: string) {
  const invites = await prisma.invite.findMany({
    where: {
      workspaceId,
      status: "PENDING",
      expiresAt: { gt: new Date() },
    },
    select: {
      inviteId: true,
      email: true,
      role: true,
      expiresAt: true,
      createdAt: true,
      inviter: { select: { userId: true, firstName: true, lastName: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return invites.map((inv) => ({
    inviteId: inv.inviteId,
    email: inv.email,
    role: inv.role,
    expiresAt: inv.expiresAt,
    createdAt: inv.createdAt,
    invitedBy: inv.inviter,
  }));
}

// ── Revoke Invite ─────────────────────────────────────────────────────────────

export async function revokeInvite(
  workspaceId: string,
  inviteId: string,
  callerRole: WorkspaceRole
): Promise<void> {
  const invite = await prisma.invite.findUnique({
    where: { inviteId },
    select: { workspaceId: true, status: true, role: true },
  });

  if (!invite || invite.workspaceId !== workspaceId || invite.status !== "PENDING") {
    throw ApiError.notFound("INVITE_NOT_FOUND", "Invite not found or already resolved");
  }

  if (!canAssignRole(callerRole, invite.role)) {
    throw ApiError.forbidden(
      "CANNOT_ASSIGN_ROLE",
      "You can't revoke an invite for a role equal to or higher than your own"
    );
  }

  await prisma.invite.update({
    where: { inviteId },
    data: { status: "REVOKED" },
  });
}

// ── Resend Invite ─────────────────────────────────────────────────────────────

export async function resendInvite(
  workspaceId: string,
  inviteId: string,
  callerRole: WorkspaceRole
): Promise<{ message: string; inviteId: string; expiresAt: Date; emailSent: boolean }> {
  const invite = await prisma.invite.findUnique({
    where: { inviteId },
    select: { workspaceId: true, status: true, email: true, role: true },
  });

  if (!invite || invite.workspaceId !== workspaceId) {
    throw ApiError.notFound("INVITE_NOT_FOUND", "Invite not found");
  }

  if (invite.status !== "PENDING") {
    throw ApiError.badRequest("INVITE_NOT_PENDING", "Only PENDING invites can be resent");
  }

  if (!canAssignRole(callerRole, invite.role)) {
    throw ApiError.forbidden(
      "CANNOT_ASSIGN_ROLE",
      "You can't resend an invite for a role equal to or higher than your own"
    );
  }

  const workspace = await prisma.workspace.findUnique({
    where: { workspaceId },
    select: { name: true },
  });

  const { rawToken, tokenHash } = generateRawTokenWithHash();
  const expiresAt = new Date(Date.now() + INVITE_EXPIRY_HOURS * 60 * 60 * 1000);

  await prisma.invite.update({
    where: { inviteId },
    data: { tokenHash, expiresAt },
  });

  const inviteUrl = `${env.FRONTEND_URL}/invites/accept?token=${rawToken}`;
  let emailSent = false;

  try {
    await sendMail({
      to: invite.email,
      subject: `You've been invited to ${workspace?.name ?? "a workspace"} on TeamFlow`,
      html: inviteEmailHtml(workspace?.name ?? "your workspace", invite.role, inviteUrl),
    });
    emailSent = true;
  } catch (err) {
    console.error("Failed to resend invite email:", err);
  }

  return {
    message: "Invite resent",
    inviteId,
    expiresAt,
    emailSent,
  };
}
