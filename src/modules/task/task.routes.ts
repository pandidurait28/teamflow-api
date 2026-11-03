import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requireRole } from "@/middleware/requireRole";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as c from "@/modules/task/task.controller";
import {
  projectTasksParamSchema,
  taskParamSchema,
  createTaskSchema,
  updateTaskSchema,
  moveTaskSchema,
} from "@/modules/task/task.schema";

// mounted at /workspaces/:workspaceId/projects/:projectId/tasks
// any workspace member can call these, the service checks project access
const router = Router({ mergeParams: true });

router.use(authenticate);

// list tasks
router.get(
  "/",
  validate(projectTasksParamSchema, "params"),
  requireRole(),
  asyncHandler(c.listTasks)
);

// create task
router.post(
  "/",
  validate({ params: projectTasksParamSchema, body: createTaskSchema }),
  requireRole(),
  asyncHandler(c.createTask)
);

// get task
router.get(
  "/:taskId",
  validate(taskParamSchema, "params"),
  requireRole(),
  asyncHandler(c.getTask)
);

// update task
router.patch(
  "/:taskId",
  validate({ params: taskParamSchema, body: updateTaskSchema }),
  requireRole(),
  asyncHandler(c.updateTask)
);

// move task
router.patch(
  "/:taskId/move",
  validate({ params: taskParamSchema, body: moveTaskSchema }),
  requireRole(),
  asyncHandler(c.moveTask)
);

// delete task
router.delete(
  "/:taskId",
  validate(taskParamSchema, "params"),
  requireRole(),
  asyncHandler(c.deleteTask)
);

export default router;