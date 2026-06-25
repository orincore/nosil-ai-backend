import { Router } from "express";
import rateLimit from "express-rate-limit";
import { loginHandler, meHandler } from "@/modules/auth/auth.controller";
import { requireAuth } from "@/middleware/requireAuth";

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many login attempts. Try again later." } },
});

export const authRouter = Router();

authRouter.post("/login", loginLimiter, loginHandler);
authRouter.get("/me", requireAuth, meHandler);
