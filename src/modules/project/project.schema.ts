import { z } from "zod";
import { PROJECT_KEY_PATTERN } from "@/modules/project/project-key";

// project status values
export const PROJECT_STATUSES = ["active", "on_hold", "completed"] as const;

const uuid = (label: string) => z.string().uuid(`${label} must be a UUID`);

const nameValidator = z
  .string()
  .trim()
  .min(1, "Name is required")
  .max(100, "Name must be at most 100 characters");

const descriptionValidator = z
  .string()
  .trim()
  .max(2000, "Description must be at most 2000 characters");

const keyValidator = z
  .string()
  .trim()
  .toUpperCase()
  .regex(PROJECT_KEY_PATTERN, "Key must be 2 to 10 letters or digits and start with a letter");

const colorValidator = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex value like #3b82f6");

// params
export const workspaceParamSchema = z.object({
  workspaceId: uuid("workspaceId"),
});

export const projectParamSchema = z.object({
  workspaceId: uuid("workspaceId"),
  projectId: uuid("projectId"),
});

export const projectMemberParamSchema = z.object({
  workspaceId: uuid("workspaceId"),
  projectId: uuid("projectId"),
  userId: uuid("userId"),
});

export const labelParamSchema = z.object({
  workspaceId: uuid("workspaceId"),
  projectId: uuid("projectId"),
  labelId: uuid("labelId"),
});

export const columnParamSchema = z.object({
  workspaceId: uuid("workspaceId"),
  projectId: uuid("projectId"),
  columnId: uuid("columnId"),
});

export type WorkspaceParam = z.infer<typeof workspaceParamSchema>;
export type ProjectParam = z.infer<typeof projectParamSchema>;
export type ProjectMemberParam = z.infer<typeof projectMemberParamSchema>;
export type LabelParam = z.infer<typeof labelParamSchema>;
export type ColumnParam = z.infer<typeof columnParamSchema>;

// list projects query
export const listProjectsQuerySchema = z.object({
  archived: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;

// create project
export const createProjectSchema = z.object({
  name: nameValidator,
  // made from the name when left out
  key: keyValidator.optional(),
  description: descriptionValidator.optional(),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;

// update project
export const updateProjectSchema = z
  .object({
    name: nameValidator.optional(),
    key: keyValidator.optional(),
    description: descriptionValidator.nullable().optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    isArchived: z.boolean().optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });

export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

// add project member
export const addProjectMemberSchema = z.object({
  userId: uuid("userId"),
});

export type AddProjectMemberInput = z.infer<typeof addProjectMemberSchema>;

// labels
export const createLabelSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(50, "Name must be at most 50 characters"),
  color: colorValidator,
});

export const updateLabelSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(50, "Name must be at most 50 characters").optional(),
    color: colorValidator.optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });

export type CreateLabelInput = z.infer<typeof createLabelSchema>;
export type UpdateLabelInput = z.infer<typeof updateLabelSchema>;

// columns
export const createColumnSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(50, "Name must be at most 50 characters"),
  color: colorValidator.nullable().optional(),
});

export const updateColumnSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(50, "Name must be at most 50 characters").optional(),
    color: colorValidator.nullable().optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });

export const reorderColumnsSchema = z.object({
  columnIds: z.array(uuid("columnId")).min(1, "columnIds is required"),
});

export type CreateColumnInput = z.infer<typeof createColumnSchema>;
export type UpdateColumnInput = z.infer<typeof updateColumnSchema>;
export type ReorderColumnsInput = z.infer<typeof reorderColumnsSchema>;