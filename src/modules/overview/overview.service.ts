import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { Access, can } from "@/modules/rbac/access";
import { P } from "@/modules/rbac/permissions.registry";
import { cardSelect, toCard, userBrief } from "@/modules/task/task.service";
import { MyTasksQuery } from "@/modules/overview/overview.schema";

const MY_TASKS_LIMIT = 200;
const DONE_LIMIT = 50;
const ACTIVITY_LIMIT = 10;
const DAY = 24 * 60 * 60 * 1000;

// active projects the caller can open
function visibleProjects(access: Access): Prisma.ProjectWhereInput {
  return {
    workspaceId: access.workspaceId,
    isArchived: false,
    ...(can(access, P.projectReadAll) ? {} : { members: { some: { userId: access.userId } } }),
  };
}

// work is done when it reaches the last column of its board
async function loadDoneColumnIds(access: Access): Promise<string[]> {
  const boards = await prisma.board.findMany({
    where: { project: visibleProjects(access) },
    select: { columns: { orderBy: { position: "asc" }, select: { columnId: true } } },
  });
  return boards.flatMap(({ columns }) => {
    const last = columns[columns.length - 1];
    // a single column can't tell open from done
    return last && columns.length > 1 ? [last.columnId] : [];
  });
}

const listSelect = {
  ...cardSelect,
  project: { select: { projectId: true, name: true, key: true } },
  column: { select: { name: true, color: true } },
} satisfies Prisma.TaskSelect;

type ListSource = Prisma.TaskGetPayload<{ select: typeof listSelect }>;

const toListItem = (t: ListSource, doneIds: ReadonlySet<string>) => ({
  ...toCard(t),
  project: t.project,
  column: t.column,
  isDone: doneIds.has(t.columnId),
});

const byDueDate: Prisma.TaskOrderByWithRelationInput[] = [
  { dueDate: { sort: "asc", nulls: "last" } },
  { priority: "desc" },
  { createdAt: "asc" },
];

// my tasks across every project of the workspace
export async function listMyTasks(access: Access, { view }: MyTasksQuery) {
  const doneIds = await loadDoneColumnIds(access);
  const tasks = await prisma.task.findMany({
    where: {
      project: visibleProjects(access),
      ...(view === "created" ? { createdBy: access.userId } : { assigneeId: access.userId }),
      columnId: view === "done" ? { in: doneIds } : { notIn: doneIds },
    },
    orderBy: view === "done" ? { updatedAt: "desc" } : byDueDate,
    take: view === "done" ? DONE_LIMIT : MY_TASKS_LIMIT,
    select: listSelect,
  });
  const done = new Set(doneIds);
  return tasks.map((t) => toListItem(t, done));
}

// "cp-12" finds exactly that ticket
const TICKET_KEY = /^([a-z][a-z0-9]{1,9})-(\d{1,9})$/i;

// projects and tasks matching a text
export async function search(access: Access, q: string) {
  const [, projectKey, number] = TICKET_KEY.exec(q) ?? [];
  const contains = { contains: q, mode: "insensitive" } as const;
  const [projects, tasks, doneIds] = await Promise.all([
    prisma.project.findMany({
      where: { ...visibleProjects(access), OR: [{ name: contains }, { key: { equals: q, mode: "insensitive" } }] },
      orderBy: { name: "asc" },
      take: 5,
      select: { projectId: true, name: true },
    }),
    can(access, P.taskRead)
      ? prisma.task.findMany({
          where: {
            project: visibleProjects(access),
            OR: [
              { title: contains },
              { description: contains },
              ...(projectKey
                ? [{ project: { key: projectKey.toUpperCase() }, number: Number(number) }]
                : []),
            ],
          },
          orderBy: { updatedAt: "desc" },
          take: 10,
          select: listSelect,
        })
      : [],
    loadDoneColumnIds(access),
  ]);
  const done = new Set(doneIds);
  return { projects, tasks: tasks.map((t) => toListItem(t, done)) };
}

const PROJECTS_LIMIT = 6;
const MEMBERS_LIMIT = 4;

const progressSelect = {
  projectId: true,
  name: true,
  key: true,
  status: true,
  boards: {
    select: {
      columns: {
        orderBy: { position: "asc" },
        select: { columnId: true, name: true, color: true, _count: { select: { tasks: true } } },
      },
    },
  },
  members: { orderBy: { joinedAt: "asc" }, take: MEMBERS_LIMIT, select: { user: { select: userBrief } } },
  sprints: {
    where: { status: "ACTIVE" },
    select: { name: true, endDate: true, tasks: { select: { columnId: true, storyPoints: true } } },
  },
  _count: { select: { members: true } },
} satisfies Prisma.ProjectSelect;

type ProgressSource = Prisma.ProjectGetPayload<{ select: typeof progressSelect }>;

// where the tickets of a project stand, and how its active sprint is going
function toProgress(p: ProgressSource, doneIds: ReadonlySet<string>) {
  const columns = p.boards.flatMap((b) => b.columns);
  const sprint = p.sprints[0];
  const sprintDone = sprint?.tasks.filter((t) => doneIds.has(t.columnId)) ?? [];
  const points = (tasks: { storyPoints: number | null }[]) =>
    tasks.reduce((sum, t) => sum + (t.storyPoints ?? 0), 0);

  return {
    projectId: p.projectId,
    name: p.name,
    key: p.key,
    status: p.status,
    total: columns.reduce((sum, c) => sum + c._count.tasks, 0),
    done: columns.reduce((sum, c) => sum + (doneIds.has(c.columnId) ? c._count.tasks : 0), 0),
    columns: columns.map(({ _count, ...column }) => ({ ...column, taskCount: _count.tasks })),
    members: p.members.map((m) => m.user),
    memberCount: p._count.members,
    sprint: sprint
      ? {
          name: sprint.name,
          endDate: sprint.endDate,
          count: sprint.tasks.length,
          doneCount: sprintDone.length,
          points: points(sprint.tasks),
          donePoints: points(sprintDone),
        }
      : null,
  };
}

// numbers, project progress and latest activity for the dashboard
export async function getSummary(access: Access, today: Date) {
  const doneIds = await loadDoneColumnIds(access);
  const inSevenDays = new Date(today.getTime() + 7 * DAY);
  const open: Prisma.TaskWhereInput = {
    project: visibleProjects(access),
    columnId: { notIn: doneIds },
  };
  const mine: Prisma.TaskWhereInput = { ...open, assigneeId: access.userId };
  const sevenDaysAgo = new Date(today.getTime() - 7 * DAY);

  const [myOpen, myOverdue, myDueSoon, myFinished, unassigned, upNext, projects, overdues, history, comments] =
    await Promise.all([
      prisma.task.count({ where: mine }),
      prisma.task.count({ where: { ...mine, dueDate: { lt: today } } }),
      prisma.task.count({ where: { ...mine, dueDate: { gte: today, lt: inSevenDays } } }),
      prisma.task.count({
        where: { ...mine, columnId: { in: doneIds }, completedAt: { gte: sevenDaysAgo } },
      }),
      prisma.task.count({ where: { ...open, assigneeId: null } }),
      prisma.task.findMany({ where: mine, orderBy: byDueDate, take: 6, select: listSelect }),
      prisma.project.findMany({
        where: visibleProjects(access),
        orderBy: { updatedAt: "desc" },
        take: PROJECTS_LIMIT,
        select: progressSelect,
      }),
      prisma.task.groupBy({ by: ["projectId"], where: { ...open, dueDate: { lt: today } }, _count: true }),
      prisma.taskHistory.findMany({
        where: { task: { project: visibleProjects(access) } },
        orderBy: { createdAt: "desc" },
        take: ACTIVITY_LIMIT,
        select: {
          taskHistoryId: true,
          fieldName: true,
          oldValue: true,
          newValue: true,
          createdAt: true,
          changer: { select: userBrief },
          task: { select: { taskId: true, title: true, projectId: true } },
        },
      }),
      prisma.comment.findMany({
        where: { contentMarkdown: { not: "" }, task: { project: visibleProjects(access) } },
        orderBy: { createdAt: "desc" },
        take: ACTIVITY_LIMIT,
        select: {
          commentId: true,
          createdAt: true,
          author: { select: userBrief },
          task: { select: { taskId: true, title: true, projectId: true } },
        },
      }),
    ]);

  const done = new Set(doneIds);

  const activity = [
    ...history.map((h) => ({
      id: h.taskHistoryId,
      fieldName: h.fieldName,
      oldValue: h.oldValue,
      newValue: h.newValue,
      createdAt: h.createdAt,
      user: h.changer,
      task: h.task,
    })),
    ...comments.map((c) => ({
      id: c.commentId,
      fieldName: "comment",
      oldValue: null,
      newValue: null,
      createdAt: c.createdAt,
      user: c.author,
      task: c.task,
    })),
  ]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, ACTIVITY_LIMIT);

  return {
    counts: { myOpen, myOverdue, myDueSoon, myFinished, unassigned },
    upNext: upNext.map((t) => toListItem(t, done)),
    projects: projects.map((p) => ({
      ...toProgress(p, done),
      overdue: overdues.find((o) => o.projectId === p.projectId)?._count ?? 0,
    })),
    activity,
  };
}
