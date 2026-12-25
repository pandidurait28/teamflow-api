import { Request, Response } from "express";
import * as attachmentService from "@/modules/attachment/attachment.service";
import { TaskParam } from "@/modules/task/task.schema";
import { AttachmentParam, CreateAttachmentInput } from "@/modules/attachment/attachment.schema";

// list attachments
export async function listAttachments(req: Request<TaskParam>, res: Response) {
  const { workspaceId, projectId, taskId } = req.params;
  res
    .status(200)
    .json(
      await attachmentService.listAttachments(workspaceId, projectId, taskId, req.user!.userId, req.access!)
    );
}

// create upload ticket
export async function createTicket(req: Request<TaskParam>, res: Response) {
  const { workspaceId, projectId, taskId } = req.params;
  res
    .status(201)
    .json(await attachmentService.createTicket(workspaceId, projectId, taskId, req.user!.userId, req.access!));
}

// create attachment
export async function createAttachment(
  req: Request<TaskParam, unknown, CreateAttachmentInput>,
  res: Response
) {
  const { workspaceId, projectId, taskId } = req.params;
  const attachment = await attachmentService.createAttachment(
    workspaceId,
    projectId,
    taskId,
    req.user!.userId,
    req.access!,
    req.body
  );
  res.status(201).json(attachment);
}

// delete attachment
export async function deleteAttachment(req: Request<AttachmentParam>, res: Response) {
  const { workspaceId, projectId, taskId, attachmentId } = req.params;
  await attachmentService.deleteAttachment(
    workspaceId,
    projectId,
    taskId,
    attachmentId,
    req.user!.userId,
    req.access!
  );
  res.status(204).send();
}
