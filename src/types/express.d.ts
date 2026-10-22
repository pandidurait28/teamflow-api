
import { WorkspaceRole } from "@/generated/prisma/client";

declare global {
  namespace Express {
    interface Request {
      /** Set by middleware/authenticate.ts after verifying the JWT access token. */
      user?: {
        userId: string;
        jti: string;
      };
      /** Set by middleware/requireRole.ts after resolving the caller's workspace role. */
      workspaceRole?: WorkspaceRole;
    }
  }
}

// Ensures this file is treated as a module (required for global augmentation).
export { };
