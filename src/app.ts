import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors'
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from 'cookie-parser'
import { env } from "@/config/env";
import { notFound } from "@/middleware/notFound";
import { errorHandler } from "@/middleware/errorHandler";
import authRoutes from "@/modules/auth/auth.routes";
import workspaceRoutes from "@/modules/workspace/workspace.routes";
import projectRoutes from "@/modules/project/project.routes";
import taskRoutes from "@/modules/task/task.routes";
import roleRoutes from "@/modules/role/role.routes";
import sprintRoutes from "@/modules/sprint/sprint.routes";
import commentRoutes from "@/modules/comment/comment.routes";
import checklistRoutes from "@/modules/checklist/checklist.routes";
import attachmentRoutes from "@/modules/attachment/attachment.routes";
import notificationRoutes from "@/modules/notification/notification.routes";
import overviewRoutes from "@/modules/overview/overview.routes";

export function createApp() {
    const app = express();
    // behind a hosting proxy, so req.ip is the client and not the load balancer
    app.set("trust proxy", 1);
    app.use(helmet());
    app.use(
        cors({
            origin: env.CORS_ORIGIN,
            credentials: true,
        })
    );
    app.use(express.json());
    app.use(cookieParser());
    app.use(morgan(env.NODE_ENV === "development" ? "dev" : "combined"));

    app.get("/health", (_req: Request, res: Response) => {
        res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
    });
    app.use("/api/auth", authRoutes);
    app.use("/api/workspaces", workspaceRoutes);
    app.use("/api/workspaces/:workspaceId/roles", roleRoutes);
    app.use("/api/workspaces/:workspaceId/projects", projectRoutes);
    app.use("/api/workspaces/:workspaceId/projects/:projectId/tasks", taskRoutes);
    app.use("/api/workspaces/:workspaceId/projects/:projectId/sprints", sprintRoutes);
    app.use("/api/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/comments", commentRoutes);
    app.use("/api/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/checklists", checklistRoutes);
    app.use("/api/workspaces/:workspaceId/projects/:projectId/tasks/:taskId/attachments", attachmentRoutes);
    app.use("/api/workspaces/:workspaceId/overview", overviewRoutes);
    app.use("/api/notifications", notificationRoutes);

    app.use(notFound);
    app.use(errorHandler);

    return app;
}