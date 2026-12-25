import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requirePermission } from "@/middleware/requirePermission";
import { P } from "@/modules/rbac/permissions.registry";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as c from "@/modules/attachment/attachment.controller";
import { taskParamSchema } from "@/modules/task/task.schema";
import { attachmentParamSchema, createAttachmentSchema } from "@/modules/attachment/attachment.schema";

// mounted at .../tasks/:taskId/attachments
const router = Router({ mergeParams: true });

router.use(authenticate);

// list attachments
router.get(
  "/",
  validate(taskParamSchema, "params"),
  requirePermission(P.taskRead),
  asyncHandler(c.listAttachments)
);

// signed ticket, the browser uploads the file itself
router.post(
  "/upload-ticket",
  validate(taskParamSchema, "params"),
  requirePermission(P.taskUpdate),
  asyncHandler(c.createTicket)
);

// create attachment
router.post(
  "/",
  validate({ params: taskParamSchema, body: createAttachmentSchema }),
  requirePermission(P.taskUpdate),
  asyncHandler(c.createAttachment)
);

// delete attachment, the service checks who added it
router.delete(
  "/:attachmentId",
  validate(attachmentParamSchema, "params"),
  requirePermission(P.taskUpdate),
  asyncHandler(c.deleteAttachment)
);

export default router;
