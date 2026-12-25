import { z } from "zod";
import { projectTasksParamSchema } from "@/modules/task/task.schema";

const nameValidator = z
  .string()
  .trim()
  .min(1, "Sprint name is required")
  .max(60, "Sprint name must be at most 60 characters");

const goalValidator = z.string().trim().max(300, "Sprint goal must be at most 300 characters");

// date only (2026-11-10), stored as midnight UTC
const dateValidator = z
  .string()
  .refine((v) => /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v.slice(0, 10))), {
    message: "Must be a valid date like 2026-11-10",
  })
  .transform((v) => new Date(v.slice(0, 10)));

export const sprintParamSchema = projectTasksParamSchema.extend({
  sprintId: z.string().uuid("sprintId must be a UUID"),
});
export type SprintParam = z.infer<typeof sprintParamSchema>;

// without a name it becomes "Sprint 4"
export const createSprintSchema = z.object({
  name: nameValidator.optional(),
  goal: goalValidator.optional(),
});
export type CreateSprintInput = z.infer<typeof createSprintSchema>;

export const updateSprintSchema = z
  .object({
    name: nameValidator.optional(),
    goal: goalValidator.nullable().optional(),
    startDate: dateValidator.nullable().optional(),
    endDate: dateValidator.nullable().optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });
export type UpdateSprintInput = z.infer<typeof updateSprintSchema>;

export const startSprintSchema = z.object({
  name: nameValidator.optional(),
  goal: goalValidator.nullable().optional(),
  startDate: dateValidator,
  endDate: dateValidator,
});
export type StartSprintInput = z.infer<typeof startSprintSchema>;

// where unfinished tickets go, null = backlog
export const completeSprintSchema = z.object({
  moveToSprintId: z.string().uuid("moveToSprintId must be a UUID").nullable(),
});
export type CompleteSprintInput = z.infer<typeof completeSprintSchema>;
