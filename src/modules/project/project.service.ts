import { Prisma } from "@/generated/prisma/client";
import { Access, can } from "@/modules/rbac/access";
import { P } from "@/modules/rbac/permissions.registry";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { freeKeyFor } from "@/modules/project/project-key";
import { fillCompletedAt } from "@/modules/sprint/planning";
import {
  CreateProjectInput,
  UpdateProjectInput,
  AddProjectMemberInput,
  CreateLabelInput,
  UpdateLabelInput,
  CreateColumnInput,
  UpdateColumnInput,
  ReorderColumnsInput,
} from "@/modules/project/project.schema";

const DEFAULT_BOARD_NAME = "Board";
const MAX_COLUMNS = 20;

// every new project starts with these columns
const DEFAULT_COLUMNS = [
  { name: "To do", position: 0, color: "#9ca3af" },
  { name: "In progress", position: 1, color: "#3b82f6" },
  { name: "Done", position: 2, color: "#22c55e" },
];

// shapes

const summarySelect = {
  projectId: true,
  name: true,
  key: true,
  description: true,
  status: true,
  isArchived: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { members: true, tasks: true } },
} satisfies Prisma.ProjectSelect;

const detailInclude = {
  _count: { select: { members: true, tasks: true } },
  boards: {
    orderBy: { createdAt: "asc" },
    take: 1,
    include: { columns: { orderBy: { position: "asc" } } },
  },
} satisfies Prisma.ProjectInclude;

type SummarySource = Prisma.ProjectGetPayload<{ select: typeof summarySelect }>;
type DetailSource = Prisma.ProjectGetPayload<{ include: typeof detailInclude }>;

export interface ProjectSummary {
  projectId: string;
  name: string;
  // prefix of its ticket numbers
  key: string;
  description: string | null;
  status: string;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
  memberCount: number;
  taskCount: number;
}

export interface BoardColumn {
  columnId: string;
  name: string;
  position: number;
  color: string | null;
}

export interface ProjectDetail extends ProjectSummary {
  workspaceId: string;
  createdBy: string;
  isMember: boolean;
  board: { boardId: string; name: string; columns: BoardColumn[] } | null;
}

function toSummary(p: SummarySource): ProjectSummary {
  return {
    projectId: p.projectId,
    name: p.name,
    key: p.key,
    description: p.description,
    status: p.status,
    isArchived: p.isArchived,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    memberCount: p._count.members,
    taskCount: p._count.tasks,
  };
}

function toColumn(c: { columnId: string; name: string; position: number; color: string | null }): BoardColumn {
  return { columnId: c.columnId, name: c.name, position: c.position, color: c.color };
}

function toDetail(p: DetailSource, isMember: boolean): ProjectDetail {
  const board = p.boards[0];
  return {
    ...toSummary(p),
    workspaceId: p.workspaceId,
    createdBy: p.createdBy,
    isMember,
    board: board
      ? { boardId: board.boardId, name: board.name, columns: board.columns.map(toColumn) }
      : null,
  };
}

// helpers

function isUniqueError(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

// 404 if the project is not in this workspace
async function assertProjectInWorkspace(workspaceId: string, projectId: string) {
  const project = await prisma.project.findFirst({
    where: { projectId, workspaceId },
    select: { projectId: true },
  });
  if (!project) throw ApiError.notFound("PROJECT_NOT_FOUND", "Project not found");
}

async function isProjectMember(projectId: string, userId: string) {
  const member = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { projectMemberId: true },
  });
  return !!member;
}

// anyone with project:read_all sees every project, the rest only their own
// returns whether the caller is a project member
export async function assertProjectAccess(
  workspaceId: string,
  projectId: string,
  userId: string,
  access: Access
) {
  await assertProjectInWorkspace(workspaceId, projectId);
  const member = await isProjectMember(projectId, userId);
  if (!can(access, P.projectReadAll) && !member) {
    throw ApiError.notFound("PROJECT_NOT_FOUND", "Project not found");
  }
  return member;
}

async function assertNameFree(workspaceId: string, name: string, excludeProjectId?: string) {
  const clash = await prisma.project.findFirst({
    where: {
      workspaceId,
      name: { equals: name, mode: "insensitive" },
      ...(excludeProjectId ? { NOT: { projectId: excludeProjectId } } : {}),
    },
    select: { projectId: true },
  });
  if (clash) {
    throw ApiError.conflict("PROJECT_NAME_TAKEN", "A project with this name already exists");
  }
}

async function assertKeyFree(workspaceId: string, key: string, excludeProjectId?: string) {
  const clash = await prisma.project.findFirst({
    where: { workspaceId, key, ...(excludeProjectId ? { NOT: { projectId: excludeProjectId } } : {}) },
    select: { name: true },
  });
  if (clash) {
    throw ApiError.conflict("PROJECT_KEY_TAKEN", `The key ${key} is already used by ${clash.name}`);
  }
}

async function loadDetail(projectId: string, isMember: boolean) {
  const project = await prisma.project.findUnique({ where: { projectId }, include: detailInclude });
  if (!project) throw ApiError.notFound("PROJECT_NOT_FOUND", "Project not found");
  return toDetail(project, isMember);
}

async function getBoard(projectId: string) {
  const board = await prisma.board.findFirst({
    where: { projectId },
    orderBy: { createdAt: "asc" },
    select: { boardId: true },
  });
  if (!board) throw ApiError.notFound("BOARD_NOT_FOUND", "Project board not found");
  return board;
}

// projects

// create project with default board and columns
export async function createProject(
  workspaceId: string,
  userId: string,
  input: CreateProjectInput
): Promise<ProjectDetail> {
  await assertNameFree(workspaceId, input.name);
  if (input.key) await assertKeyFree(workspaceId, input.key);

  const project = await prisma.project.create({
    data: {
      workspaceId,
      createdBy: userId,
      name: input.name,
      key: input.key ?? (await freeKeyFor(workspaceId, input.name)),
      description: input.description || null,
      members: { create: { userId } },
      boards: {
        create: { name: DEFAULT_BOARD_NAME, columns: { create: DEFAULT_COLUMNS } },
      },
    },
    include: detailInclude,
  });

  return toDetail(project, true);
}

// list projects
export async function listProjects(
  workspaceId: string,
  userId: string,
  access: Access,
  archived: boolean
): Promise<ProjectSummary[]> {
  const projects = await prisma.project.findMany({
    where: {
      workspaceId,
      isArchived: archived,
      ...(can(access, P.projectReadAll) ? {} : { members: { some: { userId } } }),
    },
    select: summarySelect,
    orderBy: { name: "asc" },
  });
  return projects.map(toSummary);
}

// get project
export async function getProject(
  workspaceId: string,
  projectId: string,
  userId: string,
  access: Access
): Promise<ProjectDetail> {
  const member = await assertProjectAccess(workspaceId, projectId, userId, access);
  return loadDetail(projectId, member);
}

// update project
export async function updateProject(
  workspaceId: string,
  projectId: string,
  userId: string,
  input: UpdateProjectInput
): Promise<ProjectDetail> {
  await assertProjectInWorkspace(workspaceId, projectId);
  if (input.name !== undefined) await assertNameFree(workspaceId, input.name, projectId);
  if (input.key !== undefined) await assertKeyFree(workspaceId, input.key, projectId);

  await prisma.project.update({
    where: { projectId },
    data: {
      name: input.name,
      key: input.key,
      description: input.description === undefined ? undefined : input.description || null,
      status: input.status,
      isArchived: input.isArchived,
    },
  });

  return loadDetail(projectId, await isProjectMember(projectId, userId));
}

// delete project
export async function deleteProject(workspaceId: string, projectId: string): Promise<void> {
  await assertProjectInWorkspace(workspaceId, projectId);
  await prisma.project.delete({ where: { projectId } });
}

// project members

export interface ProjectMemberItem {
  userId: string;
  firstName: string;
  lastName: string | null;
  email: string;
  avatarUrl: string | null;
  workspaceRole: { roleId: string; name: string } | null;
  isCreator: boolean;
  joinedAt: Date;
}

const memberUserSelect = {
  userId: true,
  firstName: true,
  lastName: true,
  email: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

// list project members
export async function listProjectMembers(
  workspaceId: string,
  projectId: string,
  userId: string,
  access: Access
): Promise<ProjectMemberItem[]> {
  await assertProjectAccess(workspaceId, projectId, userId, access);

  const [project, rows] = await Promise.all([
    prisma.project.findUnique({ where: { projectId }, select: { createdBy: true } }),
    prisma.projectMember.findMany({
      where: { projectId },
      orderBy: { joinedAt: "asc" },
      select: { joinedAt: true, user: { select: memberUserSelect } },
    }),
  ]);

  // workspace role of each member
  const roles = await prisma.workspaceMember.findMany({
    where: { workspaceId, userId: { in: rows.map((r) => r.user.userId) } },
    select: { userId: true, role: { select: { roleId: true, name: true } } },
  });
  const roleByUser = new Map(roles.map((r) => [r.userId, r.role]));

  return rows.map((r) => ({
    ...r.user,
    workspaceRole: roleByUser.get(r.user.userId) ?? null,
    isCreator: r.user.userId === project?.createdBy,
    joinedAt: r.joinedAt,
  }));
}

// add project member
export async function addProjectMember(
  workspaceId: string,
  projectId: string,
  callerId: string,
  input: AddProjectMemberInput
): Promise<ProjectMemberItem> {
  const project = await prisma.project.findFirst({
    where: { projectId, workspaceId },
    select: { name: true, createdBy: true, workspace: { select: { slug: true } } },
  });
  if (!project) throw ApiError.notFound("PROJECT_NOT_FOUND", "Project not found");

  // target must already be in the workspace
  const workspaceMember = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: input.userId } },
    select: { role: { select: { roleId: true, name: true } }, user: { select: memberUserSelect } },
  });
  if (!workspaceMember) {
    throw ApiError.notFound("USER_NOT_IN_WORKSPACE", "This user is not a member of the workspace");
  }

  if (await isProjectMember(projectId, input.userId)) {
    throw ApiError.conflict("ALREADY_PROJECT_MEMBER", "This user is already in the project");
  }

  try {
    const member = await prisma.projectMember.create({
      data: { projectId, userId: input.userId },
      select: { joinedAt: true },
    });

    // tell them they were added
    if (input.userId !== callerId) {
      await prisma.notification.create({
        data: {
          userId: input.userId,
          type: "PROJECT_INVITE",
          message: `You were added to the project ${project.name}`,
          link: `/w/${project.workspace.slug}/projects/${projectId}`,
        },
      });
    }

    return {
      ...workspaceMember.user,
      workspaceRole: workspaceMember.role,
      isCreator: input.userId === project.createdBy,
      joinedAt: member.joinedAt,
    };
  } catch (err) {
    if (isUniqueError(err)) {
      throw ApiError.conflict("ALREADY_PROJECT_MEMBER", "This user is already in the project");
    }
    throw err;
  }
}

// remove project member (needs project_member:remove, or leave yourself)
export async function removeProjectMember(
  workspaceId: string,
  projectId: string,
  callerId: string,
  access: Access,
  targetUserId: string
): Promise<void> {
  await assertProjectInWorkspace(workspaceId, projectId);

  if (!can(access, P.projectMemberRemove) && callerId !== targetUserId) {
    throw ApiError.forbidden("INSUFFICIENT_ROLE", "You can only remove yourself from a project");
  }

  const target = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId: targetUserId } },
    select: { projectMemberId: true },
  });
  if (!target) {
    throw ApiError.notFound("PROJECT_MEMBER_NOT_FOUND", "This user is not in the project");
  }

  await prisma.$transaction([
    prisma.projectMember.delete({ where: { projectMemberId: target.projectMemberId } }),
    // their tasks in this project become unassigned
    prisma.task.updateMany({
      where: { projectId, assigneeId: targetUserId },
      data: { assigneeId: null },
    }),
  ]);
}

// labels

const labelSelect = { labelId: true, name: true, color: true } satisfies Prisma.LabelSelect;

async function assertLabelNameFree(projectId: string, name: string, excludeLabelId?: string) {
  const clash = await prisma.label.findFirst({
    where: {
      projectId,
      name: { equals: name, mode: "insensitive" },
      ...(excludeLabelId ? { NOT: { labelId: excludeLabelId } } : {}),
    },
    select: { labelId: true },
  });
  if (clash) throw ApiError.conflict("LABEL_NAME_TAKEN", "A label with this name already exists");
}

async function findLabel(projectId: string, labelId: string) {
  const label = await prisma.label.findFirst({ where: { labelId, projectId }, select: { labelId: true } });
  if (!label) throw ApiError.notFound("LABEL_NOT_FOUND", "Label not found");
}

// list labels
export async function listLabels(
  workspaceId: string,
  projectId: string,
  userId: string,
  access: Access
) {
  await assertProjectAccess(workspaceId, projectId, userId, access);
  return prisma.label.findMany({ where: { projectId }, orderBy: { name: "asc" }, select: labelSelect });
}

// create label
export async function createLabel(workspaceId: string, projectId: string, input: CreateLabelInput) {
  await assertProjectInWorkspace(workspaceId, projectId);
  await assertLabelNameFree(projectId, input.name);
  return prisma.label.create({ data: { projectId, ...input }, select: labelSelect });
}

// update label
export async function updateLabel(
  workspaceId: string,
  projectId: string,
  labelId: string,
  input: UpdateLabelInput
) {
  await assertProjectInWorkspace(workspaceId, projectId);
  await findLabel(projectId, labelId);
  if (input.name !== undefined) await assertLabelNameFree(projectId, input.name, labelId);
  return prisma.label.update({ where: { labelId }, data: input, select: labelSelect });
}

// delete label
export async function deleteLabel(workspaceId: string, projectId: string, labelId: string) {
  await assertProjectInWorkspace(workspaceId, projectId);
  await findLabel(projectId, labelId);
  await prisma.label.delete({ where: { labelId } });
}

// columns

async function findColumn(projectId: string, columnId: string) {
  const column = await prisma.column.findFirst({
    where: { columnId, board: { projectId } },
    select: { columnId: true, boardId: true },
  });
  if (!column) throw ApiError.notFound("COLUMN_NOT_FOUND", "Column not found");
  return column;
}

// create column at the end of the board
export async function createColumn(
  workspaceId: string,
  projectId: string,
  input: CreateColumnInput
): Promise<BoardColumn> {
  await assertProjectInWorkspace(workspaceId, projectId);
  const board = await getBoard(projectId);

  const stats = await prisma.column.aggregate({
    where: { boardId: board.boardId },
    _max: { position: true },
    _count: true,
  });
  if (stats._count >= MAX_COLUMNS) {
    throw ApiError.conflict("COLUMN_LIMIT", `A board can have at most ${MAX_COLUMNS} columns`);
  }

  const column = await prisma.column.create({
    data: {
      boardId: board.boardId,
      name: input.name,
      color: input.color ?? null,
      position: (stats._max.position ?? -1) + 1,
    },
  });
  return toColumn(column);
}

// update column
export async function updateColumn(
  workspaceId: string,
  projectId: string,
  columnId: string,
  input: UpdateColumnInput
): Promise<BoardColumn> {
  await assertProjectInWorkspace(workspaceId, projectId);
  await findColumn(projectId, columnId);
  const column = await prisma.column.update({ where: { columnId }, data: input });
  return toColumn(column);
}

// reorder columns, the list must contain every column once
export async function reorderColumns(
  workspaceId: string,
  projectId: string,
  input: ReorderColumnsInput
): Promise<BoardColumn[]> {
  await assertProjectInWorkspace(workspaceId, projectId);
  const board = await getBoard(projectId);

  const existing = await prisma.column.findMany({
    where: { boardId: board.boardId },
    select: { columnId: true },
  });
  const existingIds = new Set(existing.map((c) => c.columnId));
  const requested = new Set(input.columnIds);

  const sameSet =
    requested.size === input.columnIds.length &&
    requested.size === existingIds.size &&
    input.columnIds.every((id) => existingIds.has(id));
  if (!sameSet) {
    throw ApiError.badRequest("INVALID_COLUMN_ORDER", "columnIds must list every column of the board exactly once");
  }

  await prisma.$transaction(async (tx) => {
    for (const [position, columnId] of input.columnIds.entries()) {
      await tx.column.update({ where: { columnId }, data: { position } });
    }
    await fillCompletedAt(tx, projectId);
  });

  const columns = await prisma.column.findMany({
    where: { boardId: board.boardId },
    orderBy: { position: "asc" },
  });
  return columns.map(toColumn);
}

// delete column, only if empty and not the last one
export async function deleteColumn(workspaceId: string, projectId: string, columnId: string) {
  await assertProjectInWorkspace(workspaceId, projectId);
  const column = await findColumn(projectId, columnId);

  const [taskCount, columnCount] = await Promise.all([
    prisma.task.count({ where: { columnId } }),
    prisma.column.count({ where: { boardId: column.boardId } }),
  ]);
  if (columnCount <= 1) {
    throw ApiError.conflict("LAST_COLUMN", "A board needs at least one column");
  }
  if (taskCount > 0) {
    throw ApiError.conflict("COLUMN_NOT_EMPTY", "Move or delete the tasks in this column first");
  }

  await prisma.$transaction(async (tx) => {
    await tx.column.delete({ where: { columnId } });
    // close the gap in positions
    const rest = await tx.column.findMany({
      where: { boardId: column.boardId },
      orderBy: { position: "asc" },
      select: { columnId: true },
    });
    for (const [position, c] of rest.entries()) {
      await tx.column.update({ where: { columnId: c.columnId }, data: { position } });
    }
    await fillCompletedAt(tx, projectId);
  });
}