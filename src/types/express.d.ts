import type { Access } from "@/modules/rbac/access";

declare global {
  namespace Express {
    interface Request {
      // set by middleware/authenticate.ts
      user?: {
        userId: string;
        jti: string;
      };
      // set by middleware/requirePermission.ts, what the caller may do in this workspace
      access?: Access;
    }
  }
}

export {};