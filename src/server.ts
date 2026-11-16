import "dotenv/config";
import { env } from "@/config/env";
import { prisma } from "@/lib/prisma";
import { syncPermissionCatalog } from "@/modules/rbac/rbac.sync";
import { createApp } from "./app";

const app = createApp();

const startServer = async () => {
  try {
    // Verify the database connection before starting the server
    const rows = await prisma.$queryRaw<{ now: Date }[]>`SELECT NOW() AS now`;
    console.log(`Database connected successfully at ${rows[0]?.now.toISOString()}`);

    await syncPermissionCatalog();

    const server = app.listen(env.PORT, () => {
      console.log(`Server is running on http://localhost:${env.PORT}`);
    });

    const shutdown = async () => {
      server.close();
      await prisma.$disconnect();
      process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (error) {
    console.error("Failed to connect to the database or start server:", error);
    process.exit(1);
  }
};

startServer();