import { WorkspaceRole } from "@/generated/prisma/client";

// lower number = more privileged
const ROLE_RANK: Record<WorkspaceRole, number> = {
  [WorkspaceRole.SUPER_ADMIN]: 0,
  [WorkspaceRole.MANAGER]: 1,
  [WorkspaceRole.MEMBER]: 2,
};

// check if caller can assign target role
export function canAssignRole(callerRole: WorkspaceRole, targetRole: WorkspaceRole): boolean {
  if (callerRole === WorkspaceRole.SUPER_ADMIN) return true;
  return ROLE_RANK[targetRole] > ROLE_RANK[callerRole];
}