import { z } from "zod";
import { taskParamSchema } from "@/modules/task/task.schema";

const titleValidator = z
  .string()
  .trim()
  .min(1, "Title is required")
  .max(100, "Title must be at most 100 characters");

const contentValidator = z
  .string()
  .trim()
  .min(1, "Item text is required")
  .max(300, "Item must be at most 300 characters");

export const checklistParamSchema = taskParamSchema.extend({
  checklistId: z.string().uuid("checklistId must be a UUID"),
});

export const checklistItemParamSchema = checklistParamSchema.extend({
  itemId: z.string().uuid("itemId must be a UUID"),
});

export type ChecklistParam = z.infer<typeof checklistParamSchema>;
export type ChecklistItemParam = z.infer<typeof checklistItemParamSchema>;

export const checklistBodySchema = z.object({ title: titleValidator });
export type ChecklistInput = z.infer<typeof checklistBodySchema>;

export const createItemSchema = z.object({ content: contentValidator });
export type CreateItemInput = z.infer<typeof createItemSchema>;

export const updateItemSchema = z
  .object({ content: contentValidator.optional(), isDone: z.boolean().optional() })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
