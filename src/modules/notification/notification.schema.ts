import { z } from "zod";

export const listNotificationsQuerySchema = z.object({
  // id of the last notification of the previous page
  cursor: z.string().uuid("cursor must be a UUID").optional(),
  unread: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;

export const notificationParamSchema = z.object({
  notificationId: z.string().uuid("notificationId must be a UUID"),
});

export type NotificationParam = z.infer<typeof notificationParamSchema>;
