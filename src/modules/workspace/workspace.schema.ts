import { z } from "zod";

// slugs we don't want users to take
export const RESERVED_SLUGS = new Set([
  "api", "app", "admin", "login", "register", "signup", "logout",
  "forgot-password", "reset-password", "verify-email", "resend-verification",
  "invites", "invite", "onboarding", "settings", "dashboard",
  "workspaces", "workspace", "w", "new", "me", "help", "support",
  "www", "static", "assets", "public",
]);

// reused in multiple schemas below
const slugValidator = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Slug must be at least 2 characters")
  .max(50, "Slug must be at most 50 characters")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug may only contain lowercase letters, numbers and single hyphens, and can't start or end with a hyphen"
  )
  .refine((s) => !RESERVED_SLUGS.has(s), {
    message: "This slug is reserved and cannot be used",
  });

// Create workspace
export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Workspace name is required")
    .max(100, "Workspace name must be at most 100 characters"),

  slug: slugValidator,

  logoUrl: z
    .string()
    .url("Invalid logo URL")
    .max(2048, "Logo URL must be at most 2048 characters")
    .refine((u) => u.startsWith("https://"), { message: "Logo URL must use HTTPS" })
    .optional(),

  timezone: z
    .string()
    .optional()
    .refine(
      (tz) => {
        if (!tz) return true;
        try {
          new Intl.DateTimeFormat("en-US", { timeZone: tz });
          return true;
        } catch {
          return false;
        }
      },
      { message: "timezone must be a valid IANA time zone (e.g. America/New_York)" }
    ),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

// Update workspace
export const updateWorkspaceSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Workspace name is required")
      .max(100, "Workspace name must be at most 100 characters")
      .optional(),

    logoUrl: z
      .string()
      .url("Invalid logo URL")
      .max(2048, "Logo URL must be at most 2048 characters")
      .refine((u) => u.startsWith("https://"), { message: "Logo URL must use HTTPS" })
      .nullable()
      .optional(),

    timezone: z
      .string()
      .optional()
      .refine(
        (tz) => {
          if (!tz) return true;
          try {
            new Intl.DateTimeFormat("en-US", { timeZone: tz });
            return true;
          } catch {
            return false;
          }
        },
        { message: "timezone must be a valid IANA time zone (e.g. America/New_York)" }
      ),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field (name, logoUrl, timezone) must be provided",
  });

export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;

// Invite member
export const inviteMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Invalid email address")),

  roleId: z.string().uuid("roleId must be a UUID").optional(),
});

export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

// Accept invite
export const acceptInviteSchema = z.object({
  token: z.string().min(1, "Invite token is required"),
});

export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

// Change role
export const changeRoleSchema = z.object({
  roleId: z.string().uuid("roleId must be a UUID"),
});

export type ChangeRoleInput = z.infer<typeof changeRoleSchema>;

// Slug available query
export const slugAvailableQuerySchema = z.object({
  slug: z.string().min(1),
});

export type SlugAvailableQuery = z.infer<typeof slugAvailableQuerySchema>;

// Invite preview query
export const invitePreviewQuerySchema = z.object({
  token: z.string().min(1, "token is required"),
});

export type InvitePreviewQuery = z.infer<typeof invitePreviewQuerySchema>;

// Param schemas
export const workspaceIdParamSchema = z.object({
  workspaceId: z.string().uuid("workspaceId must be a UUID"),
});

export const memberParamSchema = z.object({
  workspaceId: z.string().uuid("workspaceId must be a UUID"),
  userId: z.string().uuid("userId must be a UUID"),
});

export const inviteParamSchema = z.object({
  workspaceId: z.string().uuid("workspaceId must be a UUID"),
  inviteId: z.string().uuid("inviteId must be a UUID"),
});

export const myInviteParamSchema = z.object({
  inviteId: z.string().uuid("inviteId must be a UUID"),
});

export type WorkspaceIdParam = z.infer<typeof workspaceIdParamSchema>;
export type MemberParam = z.infer<typeof memberParamSchema>;
export type InviteParam = z.infer<typeof inviteParamSchema>;
export type MyInviteParam = z.infer<typeof myInviteParamSchema>;