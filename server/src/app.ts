import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Application } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { env, features } from "./config/env";
import { isDatabaseReady } from "./config/database";
import { logger } from "./config/logger";
import { errorHandler, notFoundHandler } from "./middlewares/error";
import { authRouter } from "./modules/auth/auth.routes";
import { leadRouter, publicLeadRouter } from "./modules/leads/lead.routes";

export function createApp(): Application {
  const app = express();

  // Needed behind Render/Railway/Nginx so rate limiting sees the real client IP
  if (env.NODE_ENV === "production") app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_ORIGIN.split(",").map((o) => o.trim()),
      credentials: true, // the auth cookie must be sent cross origin in production
    }),
  );
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === "/api/health" },
      // Only log method, url and status. Bodies contain customer data.
      serializers: {
        req: (req) => ({ method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  app.get("/api/health", (_req, res) => {
    const dbUp = isDatabaseReady();
    res.status(dbUp ? 200 : 503).json({
      status: dbUp ? "ok" : "degraded",
      database: dbUp ? "up" : "down",
      // Shows which integrations are active, never the keys themselves
      integrations: { gemini: features.geminiEnabled, telegram: features.telegramEnabled },
    });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/public", publicLeadRouter);
  app.use("/api/leads", leadRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
