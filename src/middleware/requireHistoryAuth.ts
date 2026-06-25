import type { NextFunction, Request, Response } from "express";
import { AppError } from "@/utils/AppError";
import { verifyHistoryToken } from "@/utils/jwt";

export function requireHistoryAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError("Missing or invalid Authorization header", 401);
  }

  const token = header.slice("Bearer ".length);

  try {
    req.historyEmail = verifyHistoryToken(token).email;
    next();
  } catch {
    throw new AppError("Invalid or expired session — please verify your email again.", 401);
  }
}
