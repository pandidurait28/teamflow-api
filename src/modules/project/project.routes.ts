import { Router } from "express";
import { authenticate } from "@/middleware/authenticate";
import { requireMember, requirePermission } from "@/middleware/requirePermission";
import { P } from "@/modules/rbac/permissions.registry";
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
    requirePermission(P.projectCreate),
    asyncHandler(c.createProject)
);

// list projects
router.get(
    "/",
    validate({ params: workspaceParamSchema, query: listProjectsQuerySchema }),
    requirePermission(P.projectRead),
    asyncHandler(c.listProjects)
);

// get project
router.get(
    "/:projectId",
    validate(projectParamSchema, "params"),
    requirePermission(P.projectRead),
    asyncHandler(c.getProject)
);

// update project
router.patch(
    "/:projectId",
    validate({ params: projectParamSchema, body: updateProjectSchema }),
    requirePermission(P.projectUpdate),
    asyncHandler(c.updateProject)
);

// delete project
router.delete(
    "/:projectId",
    validate(projectParamSchema, "params"),
    requirePermission(P.projectDelete),
    asyncHandler(c.deleteProject)
);

// project members

router.get(
    "/:projectId/members",
    validate(projectParamSchema, "params"),
    requirePermission(P.projectRead),
    asyncHandler(c.listProjectMembers)
);

router.post(
    "/:projectId/members",
    validate({ params: projectParamSchema, body: addProjectMemberSchema }),
    requirePermission(P.projectMemberAdd),
    asyncHandler(c.addProjectMember)
);

// service allows admins, managers, or the user themselves
router.delete(
    "/:projectId/members/:userId",
    validate(projectMemberParamSchema, "params"),
    requireMember(),
    asyncHandler(c.removeProjectMember)
);

// labels

router.get(
    "/:projectId/labels",
    validate(projectParamSchema, "params"),
    requirePermission(P.projectRead),
    asyncHandler(c.listLabels)
);

router.post(
    "/:projectId/labels",
    validate({ params: projectParamSchema, body: createLabelSchema }),
    requirePermission(P.labelManage),
    asyncHandler(c.createLabel)
);

router.patch(
    "/:projectId/labels/:labelId",
    validate({ params: labelParamSchema, body: updateLabelSchema }),
    requirePermission(P.labelManage),
    asyncHandler(c.updateLabel)
);

router.delete(
    "/:projectId/labels/:labelId",
    validate(labelParamSchema, "params"),
    requirePermission(P.labelManage),
    asyncHandler(c.deleteLabel)
);

// columns

router.post(
    "/:projectId/columns",
    validate({ params: projectParamSchema, body: createColumnSchema }),
    requirePermission(P.columnManage),
    asyncHandler(c.createColumn)
);

// static path before /:columnId
router.put(
    "/:projectId/columns/order",
    validate({ params: projectParamSchema, body: reorderColumnsSchema }),
    requirePermission(P.columnManage),
    asyncHandler(c.reorderColumns)
);

router.patch(
    "/:projectId/columns/:columnId",
    validate({ params: columnParamSchema, body: updateColumnSchema }),
    requirePermission(P.columnManage),
    asyncHandler(c.updateColumn)
);

router.delete(
    "/:projectId/columns/:columnId",
    validate(columnParamSchema, "params"),
    requirePermission(P.columnManage),
    asyncHandler(c.deleteColumn)
);

export default router;