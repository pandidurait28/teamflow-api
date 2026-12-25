import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as c from "@/modules/notification/notification.controller";
import {
  listNotificationsQuerySchema,
  notificationParamSchema,
} from "@/modules/notification/notification.schema";

// mounted at /notifications, always about the signed in user, across workspaces
const router = Router();

router.use(authenticate);

// list notifications
router.get("/", validate(listNotificationsQuerySchema, "query"), asyncHandler(c.listNotifications));

// unread count
router.get("/unread-count", asyncHandler(c.countUnread));

// mark all as read
router.post("/read-all", asyncHandler(c.markAllRead));

// mark one as read
router.post(
  "/:notificationId/read",
  validate(notificationParamSchema, "params"),
  asyncHandler(c.markRead)
);

export default router;
