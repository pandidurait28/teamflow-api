import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requireMember, requirePermission } from "@/middleware/requirePermission";
import { P } from "@/modules/rbac/permissions.registry";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as c from "@/modules/task/task.controller";
import {
  projectTasksParamSchema,
  taskParamSchema,
  createTaskSchema,
  updateTaskSchema,
  moveTaskSchema,
  planTaskSchema,
} from "@/modules/task/task.schema";

// mounted at /workspaces/:workspaceId/projects/:projectId/tasks
// any workspace member can call these, the service checks project access
const router = Router({ mergeParams: true });

router.use(authenticate);

// list tasks
router.get(
  "/",
  validate(projectTasksParamSchema, "params"),
  requirePermission(P.taskRead),
  asyncHandler(c.listTasks)
);

// create task
router.post(
  "/",
  validate({ params: projectTasksParamSchema, body: createTaskSchema }),
  requirePermission(P.taskCreate),
  asyncHandler(c.createTask)
);

// get task
router.get(
  "/:taskId",
  validate(taskParamSchema, "params"),
  requirePermission(P.taskRead),
  asyncHandler(c.getTask)
);

// task history
router.get(
  "/:taskId/history",
  validate(taskParamSchema, "params"),
  requirePermission(P.taskRead),
  asyncHandler(c.listTaskHistory)
);

// update task
router.patch(
  "/:taskId",
  validate({ params: taskParamSchema, body: updateTaskSchema }),
  requirePermission(P.taskUpdate),
  asyncHandler(c.updateTask)
);

// move task
router.patch(
  "/:taskId/move",
  validate({ params: taskParamSchema, body: moveTaskSchema }),
  requirePermission(P.taskMove),
  asyncHandler(c.moveTask)
);

// plan task, sprint and order in the backlog
router.patch(
  "/:taskId/plan",
  validate({ params: taskParamSchema, body: planTaskSchema }),
  requirePermission(P.taskUpdate),
  asyncHandler(c.planTask)
);

// delete task
router.delete(
  "/:taskId",
  validate(taskParamSchema, "params"),
  requirePermission(P.taskDelete),
  asyncHandler(c.deleteTask)
);

export default router;