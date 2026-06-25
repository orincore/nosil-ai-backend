import { createApp } from "@/app";
import { checkpointer } from "@/agent/graph";
import { pool } from "@/config/db";
import { env } from "@/config/env";
import { logger } from "@/utils/logger";

async function main(): Promise<void> {
  // Idempotent — creates the checkpoint tables on first run, no-ops after.
  await checkpointer.setup();

  const app = createApp();

  const server = app.listen(env.PORT, () => {
    logger.info(`Backend listening on port ${env.PORT} [${env.NODE_ENV}]`);
  });

  function shutdown(signal: string): void {
    logger.info(`Received ${signal}, shutting down gracefully...`);

    // Force-exit if graceful shutdown hangs — PM2/systemd would otherwise
    // wait for their own (longer) SIGKILL timeout before reclaiming the port.
    const forceExitTimer = setTimeout(() => {
      logger.error("Graceful shutdown timed out, forcing exit.");
      process.exit(1);
    }, 10_000);

    server.close(() => {
      pool
        .end()
        .catch((err) => logger.error({ err }, "Error closing database pool"))
        .finally(() => {
          clearTimeout(forceExitTimer);
          logger.info("Server closed.");
          process.exit(0);
        });
    });
  }

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
