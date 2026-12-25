import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requirePermission } from "@/middleware/requirePermission";
import { P } from "@/modules/rbac/permissions.registry";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as c from "@/modules/overview/overview.controller";
import { workspaceParamSchema } from "@/modules/project/project.schema";
import { myTasksQuerySchema, searchQuerySchema, summaryQuerySchema } from "@/modules/overview/overview.schema";

// mounted at /workspaces/:workspaceId/overview
// everything here spans projects, the service only looks at projects the caller can open
const router = Router({ mergeParams: true });

router.use(authenticate);

// my tasks
router.get(
  "/my-tasks",
  validate({ params: workspaceParamSchema, query: myTasksQuerySchema }),
  requirePermission(P.projectRead, P.taskRead),
  asyncHandler(c.listMyTasks)
);

// search projects and tasks
router.get(
  "/search",
  validate({ params: workspaceParamSchema, query: searchQuerySchema }),
  requirePermission(P.projectRead),
  asyncHandler(c.search)
);

// dashboard summary
router.get(
  "/summary",
  validate({ params: workspaceParamSchema, query: summaryQuerySchema }),
  requirePermission(P.projectRead, P.taskRead),
  asyncHandler(c.getSummary)
);

export default router;
