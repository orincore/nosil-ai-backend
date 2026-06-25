import type { NextFunction, Request, Response } from "express";
import { listFeedback } from "@/modules/feedback/feedback.service";

export async function listFeedbackHandler(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const feedback = await listFeedback();
    res.status(200).json({ feedback });
  } catch (err) {
    next(err);
  }
}
