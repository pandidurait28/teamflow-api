import { Request, Response } from "express";
import * as commentService from "@/modules/comment/comment.service";
import { TaskParam } from "@/modules/task/task.schema";
import { CommentParam, CreateCommentInput, UpdateCommentInput } from "@/modules/comment/comment.schema";

// list comments
export async function listComments(req: Request<TaskParam>, res: Response) {
  const { workspaceId, projectId, taskId } = req.params;
  const comments = await commentService.listComments(
    workspaceId,
    projectId,
    taskId,
    req.user!.userId,
    req.access!
  );
  res.status(200).json(comments);
}

// create comment
export async function createComment(req: Request<TaskParam, unknown, CreateCommentInput>, res: Response) {
  const { workspaceId, projectId, taskId } = req.params;
  const comment = await commentService.createComment(
    workspaceId,
    projectId,
    taskId,
    req.user!.userId,
    req.access!,
    req.body
  );
  res.status(201).json(comment);
}

// update comment
export async function updateComment(
  req: Request<CommentParam, unknown, UpdateCommentInput>,
  res: Response
) {
  const { workspaceId, projectId, taskId, commentId } = req.params;
  const comment = await commentService.updateComment(
    workspaceId,
    projectId,
    taskId,
    commentId,
    req.user!.userId,
    req.access!,
    req.body
  );
  res.status(200).json(comment);
}

// delete comment
export async function deleteComment(req: Request<CommentParam>, res: Response) {
  const { workspaceId, projectId, taskId, commentId } = req.params;
  await commentService.deleteComment(
    workspaceId,
    projectId,
    taskId,
    commentId,
    req.user!.userId,
    req.access!
  );
  res.status(204).send();
}
