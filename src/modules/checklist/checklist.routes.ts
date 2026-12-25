import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requirePermission } from "@/middleware/requirePermission";
import { P } from "@/modules/rbac/permissions.registry";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as c from "@/modules/checklist/checklist.controller";
import { taskParamSchema } from "@/modules/task/task.schema";
import {
  checklistBodySchema,
  checklistItemParamSchema,
  checklistParamSchema,
  createItemSchema,
  updateItemSchema,
} from "@/modules/checklist/checklist.schema";

// mounted at .../tasks/:taskId/checklists
// a checklist is part of the task, so changing it needs task:update
const router = Router({ mergeParams: true });

router.use(authenticate);

// checklists

router.get(
  "/",
  validate(taskParamSchema, "params"),
  requirePermission(P.taskRead),
  asyncHandler(c.listChecklists)
);

router.post(
  "/",
  validate({ params: taskParamSchema, body: checklistBodySchema }),
  requirePermission(P.taskUpdate),
  asyncHandler(c.createChecklist)
);

router.patch(
  "/:checklistId",
  validate({ params: checklistParamSchema, body: checklistBodySchema }),
  requirePermission(P.taskUpdate),
  asyncHandler(c.updateChecklist)
);

router.delete(
  "/:checklistId",
  validate(checklistParamSchema, "params"),
  requirePermission(P.taskUpdate),
  asyncHandler(c.deleteChecklist)
);

// items

router.post(
  "/:checklistId/items",
  validate({ params: checklistParamSchema, body: createItemSchema }),
  requirePermission(P.taskUpdate),
  asyncHandler(c.createItem)
);

router.patch(
  "/:checklistId/items/:itemId",
  validate({ params: checklistItemParamSchema, body: updateItemSchema }),
  requirePermission(P.taskUpdate),
  asyncHandler(c.updateItem)
);

router.delete(
  "/:checklistId/items/:itemId",
  validate(checklistItemParamSchema, "params"),
  requirePermission(P.taskUpdate),
  asyncHandler(c.deleteItem)
);

export default router;
