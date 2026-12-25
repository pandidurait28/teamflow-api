export const P = {
  workspaceUpdate: "workspace:update",

  memberRead: "member:read",
  memberRemove: "member:remove",
  memberUpdateRole: "member:update_role",

  inviteCreate: "invite:create",
  inviteRead: "invite:read",
  inviteRevoke: "invite:revoke",

  roleRead: "role:read",
  roleCreate: "role:create",
  roleUpdate: "role:update",
  roleDelete: "role:delete",

  projectRead: "project:read",
  projectReadAll: "project:read_all",
  projectCreate: "project:create",
  projectUpdate: "project:update",
  projectDelete: "project:delete",
  projectMemberAdd: "project_member:add",
  projectMemberRemove: "project_member:remove",
  labelManage: "label:manage",
  columnManage: "column:manage",
  sprintManage: "sprint:manage",

  taskRead: "task:read",
  taskCreate: "task:create",
  taskUpdate: "task:update",
  taskMove: "task:move",
  taskDelete: "task:delete",
  taskDeleteAny: "task:delete_any",
} as const;

export type PermissionKey = (typeof P)[keyof typeof P];

const DESCRIPTIONS: Record<PermissionKey, string> = {
  "workspace:update": "Edit workspace name, logo and timezone",

  "member:read": "See the workspace member list",
  "member:remove": "Remove other members from the workspace",
  "member:update_role": "Change the role of a member",

  "invite:create": "Invite people and resend invitations",
  "invite:read": "See pending invitations",
  "invite:revoke": "Revoke pending invitations",

  "role:read": "See roles and what they allow",
  "role:create": "Create roles",
  "role:update": "Edit roles, their permissions and the default role",
  "role:delete": "Delete roles",

  "project:read": "Open projects they are a member of",
  "project:read_all": "See and open every project, even without being a member",
  "project:create": "Create projects",
  "project:update": "Edit or archive projects",
  "project:delete": "Delete projects",
  "project_member:add": "Add people to a project",
  "project_member:remove": "Remove other people from a project",
  "label:manage": "Create, edit and delete labels",
  "column:manage": "Create, edit, reorder and delete board columns",
  "sprint:manage": "Create, edit, start, complete and delete sprints",

  "task:read": "See tasks",
  "task:create": "Create tasks",
  "task:update": "Edit tasks",
  "task:move": "Move tasks between columns",
  "task:delete": "Delete tasks they created",
  "task:delete_any": "Delete any task",
};

export interface CatalogEntry {
  key: PermissionKey;
  resource: string;
  action: string;
  description: string;
}

export const PERMISSION_CATALOG: CatalogEntry[] = (
  Object.values(P) as PermissionKey[]
).map((key) => {
  const [resource = "", action = ""] = key.split(":");
  return { key, resource, action, description: DESCRIPTIONS[key] };
});

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG.map((p) => p.key);