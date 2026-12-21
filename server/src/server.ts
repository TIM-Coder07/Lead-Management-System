import { createApp } from "./app";
import { connectDatabase, disconnectDatabase } from "./config/database";
import { env, features } from "./config/env";
import { logger } from "./config/logger";
import { analysisQueue, recoverUnfinishedAnalyses } from "./modules/analysis/analysis.service";

async function main() {
  await connectDatabase(env.MONGODB_URI);

  const recovered = await recoverUnfinishedAnalyses();
  if (recovered) logger.info({ recovered }, "Re-queued unfinished lead analyses");

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, gemini: features.geminiEnabled, telegram: features.telegramEnabled },
      `API listening on http://localhost:${env.PORT}`,
    );
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down");
    server.close();
    // Give running analyses a few seconds to finish, unfinished ones are recovered on next start
    await Promise.race([analysisQueue.onIdle(), new Promise((r) => setTimeout(r, 5000))]);
    await disconnectDatabase();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.fatal({ err }, "Failed to start server");
  process.exit(1);
});
