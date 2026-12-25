import { z } from "zod";
import { taskParamSchema } from "@/modules/task/task.schema";

const contentValidator = z
  .string()
  .trim()
  .min(1, "Write something first")
  .max(5000, "Comment must be at most 5000 characters");

export const commentParamSchema = taskParamSchema.extend({
  commentId: z.string().uuid("commentId must be a UUID"),
});

export type CommentParam = z.infer<typeof commentParamSchema>;

// mentions are stored inside the text as @[Name](userId)
export const createCommentSchema = z.object({
  content: contentValidator,
  parentCommentId: z.string().uuid("parentCommentId must be a UUID").optional(),
});

export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export const updateCommentSchema = z.object({ content: contentValidator });

export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;
