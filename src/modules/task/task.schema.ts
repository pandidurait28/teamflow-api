import { z } from "zod";

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

export const TASK_TYPES = ["EPIC", "STORY", "TASK", "BUG"] as const;

const uuid = (label: string) => z.string().uuid(`${label} must be a UUID`);

const titleValidator = z
  .string()
  .trim()
  .min(1, "Title is required")
  .max(200, "Title must be at most 200 characters");

const descriptionValidator = z
  .string()
  .trim()
  .max(10000, "Description must be at most 10000 characters");

// date only (2026-11-10), stored as midnight UTC
const dueDateValidator = z
  .string()
  .refine((v) => /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v.slice(0, 10))), {
    message: "Due date must be a valid date like 2026-11-10",
  })
  .transform((v) => new Date(v.slice(0, 10)));

const storyPointsValidator = z
  .number()
  .int("Story points must be a whole number")
  .min(0, "Story points must be 0 or more")
  .max(100, "Story points must be at most 100");

const labelIdsValidator = z.array(uuid("labelId")).max(20, "A task can have at most 20 labels");

// params
export const projectTasksParamSchema = z.object({
  workspaceId: uuid("workspaceId"),
  projectId: uuid("projectId"),
});

export const taskParamSchema = z.object({
  workspaceId: uuid("workspaceId"),
  projectId: uuid("projectId"),
  taskId: uuid("taskId"),
});

export type ProjectTasksParam = z.infer<typeof projectTasksParamSchema>;
export type TaskParam = z.infer<typeof taskParamSchema>;

// create task
export const createTaskSchema = z.object({
  columnId: uuid("columnId"),
  title: titleValidator,
  description: descriptionValidator.optional(),
  type: z.enum(TASK_TYPES).optional(),
  epicId: uuid("epicId").nullable().optional(),
  sprintId: uuid("sprintId").nullable().optional(),
  storyPoints: storyPointsValidator.nullable().optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  dueDate: dueDateValidator.nullable().optional(),
  assigneeId: uuid("assigneeId").nullable().optional(),
  labelIds: labelIdsValidator.optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;

// update task
export const updateTaskSchema = z
  .object({
    title: titleValidator.optional(),
    description: descriptionValidator.nullable().optional(),
    type: z.enum(TASK_TYPES).optional(),
    epicId: uuid("epicId").nullable().optional(),
    sprintId: uuid("sprintId").nullable().optional(),
    storyPoints: storyPointsValidator.nullable().optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    dueDate: dueDateValidator.nullable().optional(),
    assigneeId: uuid("assigneeId").nullable().optional(),
    labelIds: labelIdsValidator.optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

// move task, position is the 0-based index inside the target column
export const moveTaskSchema = z.object({
  columnId: uuid("columnId"),
  position: z.number().int().min(0, "position must be 0 or more"),
});

export type MoveTaskInput = z.infer<typeof moveTaskSchema>;

// plan task: put it in a sprint or the backlog (null), in front of another ticket or at the end (null)
export const planTaskSchema = z.object({
  sprintId: uuid("sprintId").nullable(),
  beforeTaskId: uuid("beforeTaskId").nullable(),
});

export type PlanTaskInput = z.infer<typeof planTaskSchema>;
