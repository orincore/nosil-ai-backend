import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import {
  getSessionHistory,
  listSessions,
  requestOtp,
  verifyOtp,
} from "@/modules/conversationHistory/conversationHistory.service";
import { AppError } from "@/utils/AppError";

const emailSchema = z.object({ email: z.string().email() });
const verifySchema = z.object({ email: z.string().email(), otp: z.string().min(1) });

export async function requestOtpHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = emailSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError("A valid email is required", 400);

    await requestOtp(parsed.data.email);
    res.status(200).json({ message: "OTP sent (demo: use 123456)" });
  } catch (err) {
    next(err);
  }
}

export async function verifyOtpHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) throw new AppError("A valid email and otp are required", 400);

    const token = verifyOtp(parsed.data.email, parsed.data.otp);
    res.status(200).json({ token });
  } catch (err) {
    next(err);
  }
}

export async function listSessionsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const email = req.historyEmail;
    if (!email) throw new AppError("Missing verified email", 401);

    const sessions = await listSessions(email);
    res.status(200).json({ sessions });
  } catch (err) {
    next(err);
  }
}

export async function getSessionHistoryHandler(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const email = req.historyEmail;
    if (!email) throw new AppError("Missing verified email", 401);

    const sessionId = req.params.sessionId;
    if (!sessionId) throw new AppError("sessionId is required", 400);

    const messages = await getSessionHistory(sessionId, email);
    res.status(200).json({ sessionId, messages });
  } catch (err) {
    next(err);
  }
}
