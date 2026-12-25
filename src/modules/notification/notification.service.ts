import type { NotificationType } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { P } from "@/modules/rbac/permissions.registry";
import { ApiError } from "@/utils/ApiError";
import { ListNotificationsQuery } from "@/modules/notification/notification.schema";

const PAGE_SIZE = 20;

const notificationSelect = {
  notificationId: true,
  type: true,
  message: true,
  link: true,
  isRead: true,
  createdAt: true,
} as const;

interface NotifyInput {
  workspaceId: string;
  projectId: string;
  taskId: string;
  // never told about their own action
  actorId: string;
  userIds: string[];
  type: NotificationType;
  message: string;
}

// notify people about a task, anyone who can't open the project is skipped
export async function notifyProjectUsers(input: NotifyInput): Promise<void> {
  const userIds = [...new Set(input.userIds)].filter((id) => id !== input.actorId);
  if (userIds.length === 0) return;

  const workspace = await prisma.workspace.findUnique({
    where: { workspaceId: input.workspaceId },
    select: { slug: true, ownerId: true },
  });
  if (!workspace) return;

  const members = await prisma.workspaceMember.findMany({
    where: {
      workspaceId: input.workspaceId,
      userId: { in: userIds },
      OR: [
        { userId: workspace.ownerId },
        { user: { projectMemberships: { some: { projectId: input.projectId } } } },
        { role: { permissions: { some: { permission: { key: P.projectReadAll } } } } },
      ],
    },
    select: { userId: true },
  });

  await prisma.notification.createMany({
    data: members.map(({ userId }) => ({
      userId,
      type: input.type,
      message: input.message,
      link: `/w/${workspace.slug}/projects/${input.projectId}/board?task=${input.taskId}`,
    })),
  });
}

// list my notifications, newest first
export async function listNotifications(userId: string, query: ListNotificationsQuery) {
  const rows = await prisma.notification.findMany({
    where: { userId, ...(query.unread ? { isRead: false } : {}) },
    orderBy: [{ createdAt: "desc" }, { notificationId: "desc" }],
    take: PAGE_SIZE + 1,
    ...(query.cursor ? { cursor: { notificationId: query.cursor }, skip: 1 } : {}),
    select: notificationSelect,
  });
  const items = rows.slice(0, PAGE_SIZE);
  return {
    items,
    nextCursor: rows.length > PAGE_SIZE ? items[items.length - 1]!.notificationId : null,
  };
}

// unread count for the bell
export async function countUnread(userId: string) {
  return { count: await prisma.notification.count({ where: { userId, isRead: false } }) };
}

// mark one as read
export async function markRead(userId: string, notificationId: string) {
  const { count } = await prisma.notification.updateMany({
    where: { notificationId, userId },
    data: { isRead: true },
  });
  if (count === 0) throw ApiError.notFound("NOTIFICATION_NOT_FOUND", "Notification not found");
}

// mark all as read
export async function markAllRead(userId: string) {
  await prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true } });
}
