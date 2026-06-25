import { Router } from "express";
import { requireAuth } from "@/middleware/requireAuth";
import { listFeedbackHandler } from "@/modules/feedback/feedback.controller";

export const feedbackRouter = Router();

// Admin-only — the only write path is the agent's submitFeedback tool,
// called during a chat conversation. Full analytics UI is Milestone 14;
// this is the backend mechanism it will call.
feedbackRouter.get("/", requireAuth, listFeedbackHandler);
