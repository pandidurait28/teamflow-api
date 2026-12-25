import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requirePermission } from "@/middleware/requirePermission";
import { P } from "@/modules/rbac/permissions.registry";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as c from "@/modules/comment/comment.controller";
import { taskParamSchema } from "@/modules/task/task.schema";
import {
  commentParamSchema,
  createCommentSchema,
  updateCommentSchema,
} from "@/modules/comment/comment.schema";

// mounted at .../tasks/:taskId/comments
// anyone who can see the task can join the discussion, the service checks authorship
const router = Router({ mergeParams: true });

router.use(authenticate);

// list comments
router.get(
  "/",
  validate(taskParamSchema, "params"),
  requirePermission(P.taskRead),
  asyncHandler(c.listComments)
);

// create comment
router.post(
  "/",
  validate({ params: taskParamSchema, body: createCommentSchema }),
  requirePermission(P.taskRead),
  asyncHandler(c.createComment)
);

// update comment
router.patch(
  "/:commentId",
  validate({ params: commentParamSchema, body: updateCommentSchema }),
  requirePermission(P.taskRead),
  asyncHandler(c.updateComment)
);

// delete comment
router.delete(
  "/:commentId",
  validate(commentParamSchema, "params"),
  requirePermission(P.taskRead),
  asyncHandler(c.deleteComment)
);

export default router;
