import { Prisma } from "@/generated/prisma/client";
import { createUploadTicket, destroyUpload, isOwnUpload, uploadsEnabled } from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";
import { Access, can } from "@/modules/rbac/access";
import { P } from "@/modules/rbac/permissions.registry";
import { ApiError } from "@/utils/ApiError";
import { assertTaskAccess, userBrief } from "@/modules/task/task.service";
import { CreateAttachmentInput } from "@/modules/attachment/attachment.schema";

const MAX_ATTACHMENTS = 30;

// file_type of a pasted link, uploads store their mime type
const LINK_TYPE = "link";

const attachmentSelect = {
  attachmentId: true,
  fileUrl: true,
  fileName: true,
  fileType: true,
  fileSize: true,
  createdAt: true,
  uploader: { select: userBrief },
} satisfies Prisma.AttachmentSelect;

type AttachmentSource = Prisma.AttachmentGetPayload<{ select: typeof attachmentSelect }>;

function toAttachment(a: AttachmentSource) {
  return {
    attachmentId: a.attachmentId,
    kind: a.fileType === LINK_TYPE ? ("link" as const) : ("file" as const),
    url: a.fileUrl,
    name: a.fileName,
    type: a.fileType,
    size: a.fileSize,
    uploadedBy: a.uploader,
    createdAt: a.createdAt,
  };
}

// list attachments, and whether file upload is set up on this server
export async function listAttachments(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  access: Access
) {
  await assertTaskAccess(workspaceId, projectId, taskId, userId, access);
  const rows = await prisma.attachment.findMany({
    where: { taskId },
    orderBy: { createdAt: "asc" },
    select: attachmentSelect,
  });
  return { uploadsEnabled, items: rows.map(toAttachment) };
}

// signed ticket for one direct upload
export async function createTicket(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  access: Access
) {
  await assertTaskAccess(workspaceId, projectId, taskId, userId, access);
  const ticket = createUploadTicket();
  if (!ticket) {
    throw ApiError.conflict("UPLOADS_DISABLED", "File upload is not set up on this server. Paste a link instead.");
  }
  return ticket;
}

// save a pasted link or a finished upload
export async function createAttachment(
  workspaceId: string,
  projectId: string,
  taskId: string,
  userId: string,
  access: Access,
  input: CreateAttachmentInput
) {
  await assertTaskAccess(workspaceId, projectId, taskId, userId, access);

  if (input.kind === "file" && !isOwnUpload(input.url)) {
    throw ApiError.badRequest("INVALID_UPLOAD", "This file was not uploaded through TeamFlow");
  }
  if ((await prisma.attachment.count({ where: { taskId } })) >= MAX_ATTACHMENTS) {
    throw ApiError.conflict("ATTACHMENT_LIMIT", `A task can have at most ${MAX_ATTACHMENTS} attachments`);
  }

  const attachment = await prisma.attachment.create({
    data: {
      taskId,
      uploadedBy: userId,
      fileUrl: input.url,
      fileName: input.name || new URL(input.url).hostname,
      fileType: input.kind === "link" ? LINK_TYPE : input.type || "application/octet-stream",
      fileSize: input.kind === "link" ? 0 : input.size,
    },
    select: attachmentSelect,
  });
  return toAttachment(attachment);
}

// delete attachment: who added it, or anyone with task:delete_any
export async function deleteAttachment(
  workspaceId: string,
  projectId: string,
  taskId: string,
  attachmentId: string,
  userId: string,
  access: Access
) {
  await assertTaskAccess(workspaceId, projectId, taskId, userId, access);
  const attachment = await prisma.attachment.findFirst({
    where: { attachmentId, taskId },
    select: { uploadedBy: true, fileUrl: true, fileType: true },
  });
  if (!attachment) throw ApiError.notFound("ATTACHMENT_NOT_FOUND", "Attachment not found");
  if (attachment.uploadedBy !== userId && !can(access, P.taskDeleteAny)) {
    throw ApiError.forbidden("NOT_UPLOADER", "You can only remove attachments you added");
  }

  await prisma.attachment.delete({ where: { attachmentId } });

  // drop the stored file too, unless another task still points at it
  if (attachment.fileType !== LINK_TYPE) {
    const stillUsed = await prisma.attachment.count({ where: { fileUrl: attachment.fileUrl } });
    if (stillUsed === 0) await destroyUpload(attachment.fileUrl);
  }
}
