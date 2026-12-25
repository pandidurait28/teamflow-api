import { z } from "zod";

export const myTasksQuerySchema = z.object({
  view: z.enum(["assigned", "created", "done"]).default("assigned"),
});

export type MyTasksQuery = z.infer<typeof myTasksQuerySchema>;

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1, "Type something to search").max(100),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;

// the caller's own date, "today" depends on where they are
export const summaryQuerySchema = z.object({
  today: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "today must be a date like 2026-11-10")
    .refine((v) => !Number.isNaN(Date.parse(v)), "today must be a valid date")
    .transform((v) => new Date(v)),
});

export type SummaryQuery = z.infer<typeof summaryQuerySchema>;
