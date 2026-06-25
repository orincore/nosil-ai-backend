import type { NextFunction, Request, Response } from "express";
import { AppError } from "@/utils/AppError";
import { verifyAdminToken } from "@/utils/jwt";

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError("Missing or invalid Authorization header", 401);
  }

  const token = header.slice("Bearer ".length);

  try {
    req.admin = verifyAdminToken(token);
    next();
  } catch {
    throw new AppError("Invalid or expired token", 401);
  }
}
