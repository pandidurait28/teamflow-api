import { randomBytes, createHash } from "crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { sendMail } from "@/lib/mail";
import { env } from "@/config/env";
import { inviteEmailTemplate } from "@/lib/email-templates";
import { Access, assertHoldsAll, can, keysOf, roleKeysSelect } from "@/modules/rbac/access";
import { P } from "@/modules/rbac/permissions.registry";
import { createWorkspaceRoles, listCatalogKeys } from "@/modules/rbac/rbac.sync";
import { RESERVED_SLUGS } from "@/modules/workspace/workspace.schema";
import {
  CreateWorkspaceInput,
  UpdateWorkspaceInput,
  InviteMemberInput,
  AcceptInviteInput,
  ChangeRoleInput,
} from "@/modules/workspace/workspace.schema";

// ── Helpers ───────────────────────────────────────────────────────────────────

function generateRawTokenWithHash() {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  return { rawToken, tokenHash };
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
  role: { roleId: string; name: string };
  isOwner: boolean;
  permissions: string[];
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

export const membershipRoleSelect = {
  roleId: true,
  name: true,
  ...roleKeysSelect,
} satisfies Prisma.RoleSelect;

type MembershipRoleRow = Prisma.RoleGetPayload<{ select: typeof membershipRoleSelect }>;

export function toWorkspaceMembership(
  workspace: WorkspaceRow,
  userId: string,
  role: MembershipRoleRow,
  joinedAt: Date,
  catalogKeys: string[]
): WorkspaceMembership {
  const isOwner = workspace.ownerId === userId;
  return {
    workspaceId: workspace.workspaceId,
    name: workspace.name,
    slug: workspace.slug,
    logoUrl: workspace.logoUrl,
    timezone: workspace.timezone,
    ownerId: workspace.ownerId,
    createdAt: workspace.createdAt,
    role: { roleId: role.roleId, name: role.name },
    isOwner,
    permissions: isOwner ? [...catalogKeys].sort() : keysOf(role).sort(),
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
    const created = await prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.create({
        data: {
          ownerId,
          name: input.name,
          slug: input.slug,
          logoUrl: input.logoUrl ?? null,
          timezone: input.timezone ?? "UTC",
        },
      });

      const { creatorRoleId } = await createWorkspaceRoles(tx, ws.workspaceId);

      await tx.workspaceMember.create({
        data: {
          workspaceId: ws.workspaceId,
          userId: ownerId,
          roleId: creatorRoleId,
          assignedBy: ownerId,
        },
      });

      const role = await tx.role.findUniqueOrThrow({
        where: { roleId: creatorRoleId },
        select: membershipRoleSelect,
      });
      const catalogKeys = await listCatalogKeys(tx);

      return { ws, role, catalogKeys };
    });

    return toWorkspaceMembership(created.ws, ownerId, created.role, now, created.catalogKeys);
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
      role: { select: membershipRoleSelect },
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

  const catalogKeys = await listCatalogKeys();
  return memberships.map(({ workspace, role, joinedAt }) =>
    toWorkspaceMembership(workspace, userId, role, joinedAt, catalogKeys)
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
      role: { select: membershipRoleSelect },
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

  return toWorkspaceMembership(
    member.workspace,
    userId,
    member.role,
    member.joinedAt,
    await listCatalogKeys()
  );
}

// ── Update Workspace ──────────────────────────────────────────────────────────

export async function updateWorkspace(
  workspaceId: string,
  userId: string,
  input: UpdateWorkspaceInput
): Promise<WorkspaceMembership> {
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: { role: { select: membershipRoleSelect }, joinedAt: true },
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

  return toWorkspaceMembership(
    updated,
    userId,
    member.role,
    member.joinedAt,
    await listCatalogKeys()
  );
}

// ── Invite Member ─────────────────────────────────────────────────────────────

export async function inviteMember(
  workspaceId: string,
  invitedBy: string,
  access: Access,
  input: InviteMemberInput
): Promise<{ message: string; inviteId: string; expiresAt: Date; emailSent: boolean }> {
  const workspace = await prisma.workspace.findUnique({
    where: { workspaceId },
    select: { workspaceId: true, name: true, defaultRoleId: true },
  });
  if (!workspace) {
    throw ApiError.notFound("WORKSPACE_NOT_FOUND", "Workspace not found");
  }

  const roleId = input.roleId ?? workspace.defaultRoleId;
  if (!roleId) {
    throw ApiError.unprocessable("NO_DEFAULT_ROLE", "Pick a role, this workspace has no default role");
  }
  const role = await prisma.role.findFirst({
    where: { roleId, workspaceId },
    select: { roleId: true, name: true, ...roleKeysSelect },
  });
  if (!role) throw ApiError.notFound("ROLE_NOT_FOUND", "Role not found");

  assertHoldsAll(access, keysOf(role), "You can't invite someone with permissions you don't have yourself");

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
  const expiresAt = new Date(Date.now() + env.INVITE_EXPIRY_HOURS * 60 * 60 * 1000);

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
        roleId: role.roleId,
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
      html: inviteEmailTemplate(workspace.name, role.name, inviteUrl),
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

const joinInviteInclude = {
  workspace: {
    select: { workspaceId: true, name: true, slug: true, logoUrl: true, timezone: true },
  },
  role: { select: { roleId: true, name: true } },
} satisfies Prisma.InviteInclude;

type InviteToJoin = Prisma.InviteGetPayload<{ include: typeof joinInviteInclude }>;

async function joinFromInvite(userId: string, invite: InviteToJoin | null) {
  if (!invite || invite.status !== "PENDING" || invite.expiresAt < new Date()) {
    throw ApiError.badRequest(
      "INVALID_OR_EXPIRED_INVITE",
      "This invitation is invalid or has expired"
    );
  }

  // invite email must match logged-in user's email (case-insensitive)
  const user = await prisma.user.findUnique({
    where: { userId },
    select: { email: true, emailVerified: true },
  });

  if (!user || user.email.toLowerCase() !== invite.email.toLowerCase()) {
    throw ApiError.forbidden(
      "EMAIL_MISMATCH",
      "This invitation was sent to a different email address"
    );
  }

  if (!user.emailVerified) {
    throw ApiError.forbidden(
      "EMAIL_NOT_VERIFIED",
      "Verify your email before joining a workspace"
    );
  }

  // if user is already a member just mark invite accepted and return
  const existingMember = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId } },
    include: { role: { select: { roleId: true, name: true } } },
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
        data: {
          workspaceId: invite.workspaceId,
          userId,
          roleId: invite.roleId,
          assignedBy: invite.invitedBy,
        },
        include: { role: { select: { roleId: true, name: true } } },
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

// accept with the token from the email
export async function acceptInvite(userId: string, input: AcceptInviteInput) {
  const tokenHash = createHash("sha256").update(input.token).digest("hex");

  const invite = await prisma.invite.findUnique({
    where: { tokenHash },
    include: joinInviteInclude,
  });

  return joinFromInvite(userId, invite);
}

// accept from the "you've been invited" list, no token needed. The invite's
// email must equal the signed-in user's verified email, same rule as above.
export async function acceptInviteById(userId: string, inviteId: string) {
  const invite = await prisma.invite.findUnique({
    where: { inviteId },
    include: joinInviteInclude,
  });

  return joinFromInvite(userId, invite);
}

// pending invites addressed to the signed-in user's verified email
export async function listMyInvites(userId: string) {
  const user = await prisma.user.findUnique({
    where: { userId },
    select: { email: true, emailVerified: true },
  });

  if (!user || !user.emailVerified) return [];

  const invites = await prisma.invite.findMany({
    where: {
      email: { equals: user.email, mode: "insensitive" },
      status: "PENDING",
      expiresAt: { gt: new Date() },
      workspace: { members: { none: { userId } } },
    },
    orderBy: { createdAt: "desc" },
    select: {
      inviteId: true,
      expiresAt: true,
      createdAt: true,
      workspace: { select: { workspaceId: true, name: true, slug: true, logoUrl: true } },
      role: { select: { roleId: true, name: true } },
      inviter: { select: { firstName: true, lastName: true } },
    },
  });

  return invites.map((invite) => ({
    inviteId: invite.inviteId,
    workspace: invite.workspace,
    role: invite.role,
    invitedByName: `${invite.inviter.firstName}${invite.inviter.lastName ? ` ${invite.inviter.lastName}` : ""}`,
    expiresAt: invite.expiresAt,
    createdAt: invite.createdAt,
  }));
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
      role: { select: { name: true } },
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
    role: invite.role.name,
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
      role: { select: { roleId: true, name: true } },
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
  access: Access,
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

  // the member themselves, or anyone with member:remove
  if (callerUserId !== targetUserId && !can(access, P.memberRemove)) {
    throw ApiError.forbidden("MISSING_PERMISSION", "You don't have permission to remove other members");
  }

  const target = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    select: { role: { select: roleKeysSelect } },
  });

  if (!target) {
    throw ApiError.notFound("MEMBER_NOT_FOUND", "This user is not a member of the workspace");
  }

  if (callerUserId !== targetUserId) {
    assertHoldsAll(access, keysOf(target.role), "You can't remove someone whose role has permissions you don't have");
  }

  await prisma.workspaceMember.delete({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
  });
}

// ── Change Member Role ────────────────────────────────────────────────────────

export async function changeMemberRole(
  workspaceId: string,
  callerUserId: string,
  access: Access,
  targetUserId: string,
  input: ChangeRoleInput
) {
  if (callerUserId === targetUserId) {
    throw ApiError.badRequest("CANNOT_CHANGE_OWN_ROLE", "You cannot change your own role");
  }

  const targetMember = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    select: { role: { select: roleKeysSelect } },
  });

  if (!targetMember) {
    throw ApiError.notFound("MEMBER_NOT_FOUND", "This user is not a member of the workspace");
  }

  const workspace = await prisma.workspace.findUnique({
    where: { workspaceId },
    select: { ownerId: true },
  });

  if (workspace?.ownerId === targetUserId) {
    throw ApiError.forbidden("CANNOT_CHANGE_OWNER_ROLE", "The workspace owner's role cannot be changed");
  }

  const newRole = await prisma.role.findFirst({
    where: { roleId: input.roleId, workspaceId },
    select: { roleId: true, ...roleKeysSelect },
  });
  if (!newRole) throw ApiError.notFound("ROLE_NOT_FOUND", "Role not found");

  assertHoldsAll(access, keysOf(targetMember.role), "You can't change the role of someone whose role has permissions you don't have");
  assertHoldsAll(access, keysOf(newRole), "You can't give someone permissions you don't have yourself");

  const updated = await prisma.workspaceMember.update({
    where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    data: { roleId: newRole.roleId, assignedBy: callerUserId },
    select: {
      workspaceMemberId: true,
      userId: true,
      role: { select: { roleId: true, name: true } },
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
      role: { select: { roleId: true, name: true } },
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
  access: Access
): Promise<void> {
  const invite = await prisma.invite.findUnique({
    where: { inviteId },
    select: { workspaceId: true, status: true, role: { select: roleKeysSelect } },
  });

  if (!invite || invite.workspaceId !== workspaceId || invite.status !== "PENDING") {
    throw ApiError.notFound("INVITE_NOT_FOUND", "Invite not found or already resolved");
  }

  assertHoldsAll(access, keysOf(invite.role), "You can't revoke an invite for a role with permissions you don't have");

  await prisma.invite.update({
    where: { inviteId },
    data: { status: "REVOKED" },
  });
}

// ── Resend Invite ─────────────────────────────────────────────────────────────

export async function resendInvite(
  workspaceId: string,
  inviteId: string,
  access: Access
): Promise<{ message: string; inviteId: string; expiresAt: Date; emailSent: boolean }> {
  const invite = await prisma.invite.findUnique({
    where: { inviteId },
    select: {
      workspaceId: true,
      status: true,
      email: true,
      role: { select: { name: true, ...roleKeysSelect } },
    },
  });

  if (!invite || invite.workspaceId !== workspaceId) {
    throw ApiError.notFound("INVITE_NOT_FOUND", "Invite not found");
  }

  if (invite.status !== "PENDING") {
    throw ApiError.badRequest("INVITE_NOT_PENDING", "Only PENDING invites can be resent");
  }

  assertHoldsAll(access, keysOf(invite.role), "You can't resend an invite for a role with permissions you don't have");

  const workspace = await prisma.workspace.findUnique({
    where: { workspaceId },
    select: { name: true },
  });

  const { rawToken, tokenHash } = generateRawTokenWithHash();
  const expiresAt = new Date(Date.now() + env.INVITE_EXPIRY_HOURS * 60 * 60 * 1000);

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
      html: inviteEmailTemplate(workspace?.name ?? "your workspace", invite.role.name, inviteUrl),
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