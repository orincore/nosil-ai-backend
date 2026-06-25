import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  getSessionHistoryHandler,
  listSessionsHandler,
  requestOtpHandler,
  verifyOtpHandler,
} from "@/modules/conversationHistory/conversationHistory.controller";
import { requireHistoryAuth } from "@/middleware/requireHistoryAuth";

// OTP is a fixed dummy value in this demo (123456) — still rate-limited so
// it can't be hammered to enumerate which emails have history.
const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many attempts. Try again in a few minutes." } },
});

export const conversationHistoryRouter = Router();

conversationHistoryRouter.post("/request-otp", otpLimiter, requestOtpHandler);
conversationHistoryRouter.post("/verify-otp", otpLimiter, verifyOtpHandler);
conversationHistoryRouter.get("/sessions", requireHistoryAuth, listSessionsHandler);
conversationHistoryRouter.get("/sessions/:sessionId", requireHistoryAuth, getSessionHistoryHandler);
