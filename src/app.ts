import cors from "cors";
import express, { type Application } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { env } from "@/config/env";
import { errorHandler } from "@/middleware/errorHandler";
import { notFoundHandler } from "@/middleware/notFound";
import { authRouter } from "@/modules/auth/auth.routes";
import { chatRouter } from "@/modules/chat/chat.routes";
import { conversationHistoryRouter } from "@/modules/conversationHistory/conversationHistory.routes";
import { feedbackRouter } from "@/modules/feedback/feedback.routes";
import { inventoryRouter } from "@/modules/inventory/inventory.routes";
import { leadsRouter } from "@/modules/leads/leads.routes";
import { materialsRouter } from "@/modules/materials/materials.routes";
import { ordersRouter } from "@/modules/orders/orders.routes";
import { quotationRouter } from "@/modules/quotation/quotation.routes";
import { logger } from "@/utils/logger";

const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many requests. Try again later." } },
});

export function createApp(): Application {
  const app = express();

  // Required behind Nginx (or any reverse proxy) — without this, rate
  // limiting and anything reading req.ip sees the proxy's IP for every
  // request instead of the real client's X-Forwarded-For address.
  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN }));
  app.use(express.json({ limit: "1mb" }));
  app.use(pinoHttp({ logger }));

  // Broad defense-in-depth limit across every route. The tighter,
  // endpoint-specific limits (login, chat) still apply on top of this.
  app.use("/api", apiRateLimiter);

  app.get("/health", (_req, res) => {
    res.status(200).json({
      status: "ok",
      uptimeSeconds: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/materials", materialsRouter);
  app.use("/api/inventory", inventoryRouter);
  app.use("/api/chat", chatRouter);
  app.use("/api/conversation-history", conversationHistoryRouter);
  app.use("/api/quotes", quotationRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/feedback", feedbackRouter);
  app.use("/api/leads", leadsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
