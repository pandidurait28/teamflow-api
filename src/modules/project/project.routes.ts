import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requireRole } from "@/middleware/requireRole";
import { validate } from "@/middleware/validate";
import { asyncHandler } from "@/utils/asyncHandler";
import * as c from "@/modules/project/project.controller";
import {
    workspaceParamSchema,
    projectParamSchema,
    projectMemberParamSchema,
    labelParamSchema,
    columnParamSchema,
    listProjectsQuerySchema,
    createProjectSchema,
    updateProjectSchema,
    addProjectMemberSchema,
    createLabelSchema,
    updateLabelSchema,
    createColumnSchema,
    updateColumnSchema,
    reorderColumnsSchema,
} from "@/modules/project/project.schema";

// mounted at /workspaces/:workspaceId/projects
const router = Router({ mergeParams: true });

router.use(authenticate);

// projects

// create project
router.post(
    "/",
    validate({ params: workspaceParamSchema, body: createProjectSchema }),
    requireRole("SUPER_ADMIN", "MANAGER"),
    asyncHandler(c.createProject)
);

// list projects
router.get(
    "/",
    validate({ params: workspaceParamSchema, query: listProjectsQuerySchema }),
    requireRole(),
    asyncHandler(c.listProjects)
);

// get project
router.get(
    "/:projectId",
    validate(projectParamSchema, "params"),
    requireRole(),
    asyncHandler(c.getProject)
);

// update project
router.patch(
    "/:projectId",
    validate({ params: projectParamSchema, body: updateProjectSchema }),
    requireRole("SUPER_ADMIN", "MANAGER"),
    asyncHandler(c.updateProject)
);

// delete project
router.delete(
    "/:projectId",
    validate(projectParamSchema, "params"),
    requireRole("SUPER_ADMIN"),
    asyncHandler(c.deleteProject)
);

// project members

router.get(
    "/:projectId/members",
    validate(projectParamSchema, "params"),
    requireRole(),
    asyncHandler(c.listProjectMembers)
);

router.post(
    "/:projectId/members",
    validate({ params: projectParamSchema, body: addProjectMemberSchema }),
    requireRole("SUPER_ADMIN", "MANAGER"),
    asyncHandler(c.addProjectMember)
);

// service allows admins, managers, or the user themselves
router.delete(
    "/:projectId/members/:userId",
    validate(projectMemberParamSchema, "params"),
    requireRole(),
    asyncHandler(c.removeProjectMember)
);

// labels

router.get(
    "/:projectId/labels",
    validate(projectParamSchema, "params"),
    requireRole(),
    asyncHandler(c.listLabels)
);

router.post(
    "/:projectId/labels",
    validate({ params: projectParamSchema, body: createLabelSchema }),
    requireRole("SUPER_ADMIN", "MANAGER"),
    asyncHandler(c.createLabel)
);

router.patch(
    "/:projectId/labels/:labelId",
    validate({ params: labelParamSchema, body: updateLabelSchema }),
    requireRole("SUPER_ADMIN", "MANAGER"),
    asyncHandler(c.updateLabel)
);

router.delete(
    "/:projectId/labels/:labelId",
    validate(labelParamSchema, "params"),
    requireRole("SUPER_ADMIN", "MANAGER"),
    asyncHandler(c.deleteLabel)
);

// columns

router.post(
    "/:projectId/columns",
    validate({ params: projectParamSchema, body: createColumnSchema }),
    requireRole("SUPER_ADMIN", "MANAGER"),
    asyncHandler(c.createColumn)
);

// static path before /:columnId
router.put(
    "/:projectId/columns/order",
    validate({ params: projectParamSchema, body: reorderColumnsSchema }),
    requireRole("SUPER_ADMIN", "MANAGER"),
    asyncHandler(c.reorderColumns)
);

router.patch(
    "/:projectId/columns/:columnId",
    validate({ params: columnParamSchema, body: updateColumnSchema }),
    requireRole("SUPER_ADMIN", "MANAGER"),
    asyncHandler(c.updateColumn)
);

router.delete(
    "/:projectId/columns/:columnId",
    validate(columnParamSchema, "params"),
    requireRole("SUPER_ADMIN", "MANAGER"),
    asyncHandler(c.deleteColumn)
);

export default router;