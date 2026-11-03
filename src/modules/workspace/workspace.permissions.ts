import { WorkspaceRole } from "@/generated/prisma/client";

// lower number = higher privilege
const ROLE_RANK: Record<WorkspaceRole, number> = {
  [WorkspaceRole.SUPER_ADMIN]: 0,
  [WorkspaceRole.MANAGER]: 1,
  [WorkspaceRole.MEMBER]: 2,
};

// returns true if caller is allowed to assign the given role
export function canAssignRole(callerRole: WorkspaceRole, targetRole: WorkspaceRole): boolean {
  if (callerRole === WorkspaceRole.SUPER_ADMIN) return true;
  return ROLE_RANK[targetRole] > ROLE_RANK[callerRole];
}