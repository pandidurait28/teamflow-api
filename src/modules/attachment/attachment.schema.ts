import { z } from "zod";
import { taskParamSchema } from "@/modules/task/task.schema";

export const MAX_FILE_SIZE = 10 * 1024 * 1024;

export const attachmentParamSchema = taskParamSchema.extend({
  attachmentId: z.string().uuid("attachmentId must be a UUID"),
});

export type AttachmentParam = z.infer<typeof attachmentParamSchema>;

// http(s) only, so a saved link can never be a javascript: url
const urlValidator = z
  .string()
  .trim()
  .max(2048, "Link is too long")
  .refine(
    (v) => {
      try {
        return ["http:", "https:"].includes(new URL(v).protocol);
      } catch {
        return false;
      }
    },
    { message: "Enter a full link that starts with http:// or https://" }
  );

const nameValidator = z.string().trim().max(255, "Name must be at most 255 characters");

export const createAttachmentSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("link"), url: urlValidator, name: nameValidator.optional() }),
  z.object({
    kind: z.literal("file"),
    url: urlValidator,
    name: nameValidator.min(1, "File name is required"),
    type: z.string().trim().max(150),
    size: z.number().int().min(0).max(MAX_FILE_SIZE, "Files can be at most 10 MB"),
  }),
]);

export type CreateAttachmentInput = z.infer<typeof createAttachmentSchema>;
