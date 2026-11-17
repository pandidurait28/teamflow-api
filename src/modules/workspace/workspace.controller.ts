import { Request, Response } from "express";
import * as workspaceService from "@/modules/workspace/workspace.service";
import {
  CreateWorkspaceInput,
  UpdateWorkspaceInput,
  InviteMemberInput,
  AcceptInviteInput,
  ChangeRoleInput,
  SlugAvailableQuery,
  InvitePreviewQuery,
  WorkspaceIdParam,
  MemberParam,
  InviteParam,
  MyInviteParam,
} from "@/modules/workspace/workspace.schema";

// slug available
export async function slugAvailable(
  req: Request<unknown, unknown, unknown, SlugAvailableQuery>,
  res: Response
) {
  const result = await workspaceService.checkSlugAvailable(req.query.slug);
  res.status(200).json(result);
}

// invite preview (public)
export async function invitePreview(
  req: Request<unknown, unknown, unknown, InvitePreviewQuery>,
  res: Response
) {
  const result = await workspaceService.getInvitePreview(req.query.token);
  res.status(200).json(result);
}

// create workspace
export async function createWorkspace(
  req: Request<unknown, unknown, CreateWorkspaceInput>,
  res: Response
) {
  const workspace = await workspaceService.createWorkspace(req.user!.userId, req.body);
  res.status(201).json(workspace);
}

// list my workspaces
export async function listMyWorkspaces(req: Request, res: Response) {
  const workspaces = await workspaceService.listMyWorkspaces(req.user!.userId);
  res.status(200).json(workspaces);
}

// accept invite
export async function acceptInvite(
  req: Request<unknown, unknown, AcceptInviteInput>,
  res: Response
) {
  const result = await workspaceService.acceptInvite(req.user!.userId, req.body);
  res.status(200).json(result);
}

// pending invites for the signed-in user's email
export async function listMyInvites(req: Request, res: Response) {
  const invites = await workspaceService.listMyInvites(req.user!.userId);
  res.status(200).json(invites);
}

// accept an invite from that list
export async function acceptInviteById(req: Request<MyInviteParam>, res: Response) {
  const result = await workspaceService.acceptInviteById(req.user!.userId, req.params.inviteId);
  res.status(200).json(result);
}

// get workspace
export async function getWorkspace(
  req: Request<WorkspaceIdParam>,
  res: Response
) {
  const result = await workspaceService.getWorkspace(
    req.params.workspaceId,
    req.user!.userId
  );
  res.status(200).json(result);
}

// update workspace
export async function updateWorkspace(
  req: Request<WorkspaceIdParam, unknown, UpdateWorkspaceInput>,
  res: Response
) {
  const result = await workspaceService.updateWorkspace(
    req.params.workspaceId,
    req.user!.userId,
    req.body
  );
  res.status(200).json(result);
}

// invite member
export async function inviteMember(
  req: Request<{ workspaceId: string }, unknown, InviteMemberInput>,
  res: Response
) {
  const result = await workspaceService.inviteMember(
    req.params.workspaceId,
    req.user!.userId,
    req.access!,
    req.body
  );
  res.status(201).json(result);
}

// change member role
export async function changeMemberRole(
  req: Request<{ workspaceId: string; userId: string }, unknown, ChangeRoleInput>,
  res: Response
) {
  const result = await workspaceService.changeMemberRole(
    req.params.workspaceId,
    req.user!.userId,
    req.access!,
    req.params.userId,
    req.body
  );
  res.status(200).json(result);
}

// list members
export async function listMembers(
  req: Request<WorkspaceIdParam>,
  res: Response
) {
  const result = await workspaceService.listMembers(req.params.workspaceId);
  res.status(200).json(result);
}

// remove member
export async function removeMember(
  req: Request<MemberParam>,
  res: Response
) {
  await workspaceService.removeMember(
    req.params.workspaceId,
    req.user!.userId,
    req.access!,
    req.params.userId
  );
  res.status(204).send();
}

// list invites
export async function listInvites(
  req: Request<WorkspaceIdParam>,
  res: Response
) {
  const result = await workspaceService.listInvites(req.params.workspaceId);
  res.status(200).json(result);
}

// revoke invite
export async function revokeInvite(
  req: Request<InviteParam>,
  res: Response
) {
  await workspaceService.revokeInvite(
    req.params.workspaceId,
    req.params.inviteId,
    req.access!
  );
  res.status(204).send();
}

// resend invite
export async function resendInvite(
  req: Request<InviteParam>,
  res: Response
) {
  const result = await workspaceService.resendInvite(
    req.params.workspaceId,
    req.params.inviteId,
    req.access!
  );
  res.status(200).json(result);
}