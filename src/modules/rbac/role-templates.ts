import { ALL_PERMISSION_KEYS, P, type PermissionKey } from "@/modules/rbac/permissions.registry";

export interface RoleTemplate {
  /** stable id used only by the creation/backfill code, never stored */
  id: "admin" | "manager" | "member";
  name: string;
  description: string;
  permissions: PermissionKey[];
  /** role given to the person who creates the workspace */
  assignToCreator?: boolean;
  /** role used when an invite doesn't specify one */
  isDefault?: boolean;
}

export const ROLE_TEMPLATES: RoleTemplate[] = [
  {
    id: "admin",
    name: "Admin",
    description: "Full access to the workspace, including roles and members.",
    permissions: ALL_PERMISSION_KEYS,
    assignToCreator: true,
  },
  {
    id: "manager",
    name: "Manager",
    description: "Runs projects and invites people. Can't change workspace settings or roles.",
    permissions: [
      P.memberRead,
      P.inviteCreate,
      P.inviteRead,
      P.inviteRevoke,
      P.roleRead,
      P.projectRead,
      P.projectReadAll,
      P.projectCreate,
      P.projectUpdate,
      P.projectMemberAdd,
      P.projectMemberRemove,
      P.labelManage,
      P.columnManage,
      P.sprintManage,
      P.taskRead,
      P.taskCreate,
      P.taskUpdate,
      P.taskMove,
      P.taskDelete,
      P.taskDeleteAny,
    ],
  },
  {
    id: "member",
    name: "Member",
    description: "Works on tasks in the projects they belong to.",
    permissions: [
      P.memberRead,
      P.roleRead,
      P.projectRead,
      P.taskRead,
      P.taskCreate,
      P.taskUpdate,
      P.taskMove,
      P.taskDelete,
    ],
    isDefault: true,
  },
];