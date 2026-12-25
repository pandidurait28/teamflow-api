import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requirePermission } from "@/middleware/requirePermission";
import { P } from "@/modules/rbac/permissions.registry";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as c from "@/modules/sprint/sprint.controller";
import { projectTasksParamSchema } from "@/modules/task/task.schema";
import {
  completeSprintSchema,
  createSprintSchema,
  sprintParamSchema,
  startSprintSchema,
  updateSprintSchema,
} from "@/modules/sprint/sprint.schema";

// mounted at /workspaces/:workspaceId/projects/:projectId/sprints
// planning tickets into a sprint is part of the task routes
const router = Router({ mergeParams: true });

router.use(authenticate);

// list sprints
router.get(
  "/",
  validate(projectTasksParamSchema, "params"),
  requirePermission(P.taskRead),
  asyncHandler(c.listSprints)
);

// create sprint
router.post(
  "/",
  validate({ params: projectTasksParamSchema, body: createSprintSchema }),
  requirePermission(P.sprintManage),
  asyncHandler(c.createSprint)
);

// update sprint
router.patch(
  "/:sprintId",
  validate({ params: sprintParamSchema, body: updateSprintSchema }),
  requirePermission(P.sprintManage),
  asyncHandler(c.updateSprint)
);

// start sprint
router.post(
  "/:sprintId/start",
  validate({ params: sprintParamSchema, body: startSprintSchema }),
  requirePermission(P.sprintManage),
  asyncHandler(c.startSprint)
);

// complete sprint
router.post(
  "/:sprintId/complete",
  validate({ params: sprintParamSchema, body: completeSprintSchema }),
  requirePermission(P.sprintManage),
  asyncHandler(c.completeSprint)
);

// delete sprint
router.delete(
  "/:sprintId",
  validate(sprintParamSchema, "params"),
  requirePermission(P.sprintManage),
  asyncHandler(c.deleteSprint)
);

export default router;
