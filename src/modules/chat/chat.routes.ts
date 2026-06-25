import { Router } from "express";
import rateLimit from "express-rate-limit";
import { chatHandler } from "@/modules/chat/chat.controller";

const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many messages. Try again in a few minutes." } },
});

export const chatRouter = Router();

chatRouter.post("/", chatLimiter, chatHandler);
