import type { Access } from "@/modules/rbac/access";

declare global {
  namespace Express {
    interface Request {
      /** Set by middleware/authenticate.ts after verifying the JWT access token. */
      user?: {
        userId: string;
        jti: string;
      };
      /** Set by middleware/requirePermission.ts: what the caller may do in this workspace. */
      access?: Access;
    }
  }
}

// Ensures this file is treated as a module (required for global augmentation).
export { };