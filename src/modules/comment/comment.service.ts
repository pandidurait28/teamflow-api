import { Prisma } from "@/generated/prisma/client";
import { Access, can } from "@/modules/rbac/access";
import { P } from "@/modules/rbac/permissions.registry";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/utils/ApiError";
import { notifyProjectUsers } from "@/modules/notification/notification.service";
import { assertTaskAccess, fullName, userBrief } from "@/modules/task/task.service";
import { CreateCommentInput, UpdateCommentInput } from "@/modules/comment/comment.schema";

const commentSelect = {
  commentId: true,
  parentCommentId: true,
  contentMarkdown: true,
  createdAt: true,
  updatedAt: true,
  author: { select: userBrief },
} satisfies Prisma.CommentSelect;

type CommentSource = Prisma.CommentGetPayload<{ select: typeof commentSelect }>;

// a deleted comment that still has replies stays as an empty row, so the thread survives
const DELETED = "";

function toComment(c: CommentSource) {
  const isDeleted = c.contentMarkdown === DELETED;
  return {
    commentId: c.commentId,
    parentCommentId: c.parentCommentId,
    content: c.contentMarkdown,
    author: isDeleted ? null : c.author,
    isDeleted,
    isEdited: !isDeleted && c.updatedAt.getTime() - c.createdAt.getTime() > 1000,
    createdAt: c.createdAt,
  };
}

const MENTION = /@\[[^\]]+\]\(([0-9a-f-]{36})\)/gi;

export function mentionedIds(content: string): string[] {
  return [...new Set([...content.matchAll(MENTION)].map((m) => m[1]!.toLowerCase()))];
}

async function findComment(taskId: string, commentId: string) {
  const comment = await prisma.comment.findFirst({
    where: { commentId, taskId, contentMarkdown: { not: DELETED } },
    select: {
      ...commentSelect,
      userId: true,
      parent: { select: { userId: true } },
      _count: { select: { replies: true } },
    },
  });
  if (!comment) throw ApiError.notFound("COMMENT_NOT_FOUND", "Comment not found");
  return comment;
}

// list comments, oldest first, replies point to their parent
export async function listComments(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  access: Access
) {
  await assertTaskAccess(workspaceId, projectId, taskId, userId, access);
  const comments = await prisma.comment.findMany({
    where: { taskId },
    orderBy: { createdAt: "asc" },
    select: commentSelect,
  });
  return comments.map(toComment);
}

// create comment or reply
export async function createComment(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  access: Access,
  input: CreateCommentInput
) {
  const task = await assertTaskAccess(workspaceId, projectId, taskId, userId, access);

  const parent = input.parentCommentId ? await findComment(taskId, input.parentCommentId) : null;

  const comment = await prisma.comment.create({
    data: {
      taskId,
      userId,
      // threads are one level deep, a reply to a reply joins the same thread
      parentCommentId: parent ? (parent.parentCommentId ?? parent.commentId) : null,
      contentMarkdown: input.content,
    },
    select: commentSelect,
  });

  const author = fullName(comment.author);
  const mentioned = mentionedIds(input.content);
  await notifyProjectUsers({
    workspaceId,
    projectId,
    taskId,
    actorId: userId,
    userIds: mentioned,
    type: "MENTIONED",
    message: `${author} mentioned you on "${task.title}"`,
  });

  // people following the task, a mention already told the others
  const followers = [task.assigneeId, task.createdBy, parent?.userId].filter(
    (id): id is string => !!id && !mentioned.includes(id)
  );
  await notifyProjectUsers({
    workspaceId,
    projectId,
    taskId,
    actorId: userId,
    userIds: followers,
    type: "COMMENT_ADDED",
    message: `${author} commented on "${task.title}"`,
  });

  return toComment(comment);
}

// update comment, only the author
export async function updateComment(
  workspaceId: string,
  projectId: string,
  taskId: string,
  commentId: string,
  userId: string,
  access: Access,
  input: UpdateCommentInput
) {
  const task = await assertTaskAccess(workspaceId, projectId, taskId, userId, access);
  const existing = await findComment(taskId, commentId);
  if (existing.userId !== userId) {
    throw ApiError.forbidden("NOT_COMMENT_AUTHOR", "You can only edit your own comments");
  }

  const updated = await prisma.comment.update({
    where: { commentId },
    data: { contentMarkdown: input.content },
    select: commentSelect,
  });

  // only people who weren't mentioned before
  const before = mentionedIds(existing.contentMarkdown);
  await notifyProjectUsers({
    workspaceId,
    projectId,
    taskId,
    actorId: userId,
    userIds: mentionedIds(input.content).filter((id) => !before.includes(id)),
    type: "MENTIONED",
    message: `${fullName(updated.author)} mentioned you on "${task.title}"`,
  });
  return toComment(updated);
}

// delete comment: the author, or anyone with task:delete_any
export async function deleteComment(
  workspaceId: string,
  projectId: string,
  taskId: string,
  commentId: string,
  userId: string,
  access: Access
) {
  await assertTaskAccess(workspaceId, projectId, taskId, userId, access);
  const existing = await findComment(taskId, commentId);
  if (existing.userId !== userId && !can(access, P.taskDeleteAny)) {
    throw ApiError.forbidden("NOT_COMMENT_AUTHOR", "You can only delete your own comments");
  }

  if (existing._count.replies > 0) {
    await prisma.comment.update({ where: { commentId }, data: { contentMarkdown: DELETED } });
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.comment.delete({ where: { commentId } });
    // the last reply is gone, so an already deleted parent has nothing left to hold
    if (existing.parentCommentId) {
      await tx.comment.deleteMany({
        where: {
          commentId: existing.parentCommentId,
          contentMarkdown: DELETED,
          replies: { none: {} },
        },
      });
    }
  });
}
