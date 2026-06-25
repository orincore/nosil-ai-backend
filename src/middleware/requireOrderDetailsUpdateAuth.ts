import type { NextFunction, Request, Response } from "express";
import { AppError } from "@/utils/AppError";
import { verifyOrderDetailsUpdateToken } from "@/utils/jwt";

export function requireOrderDetailsUpdateAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError("Missing or invalid Authorization header", 401);
  }

  const token = header.slice("Bearer ".length);

  try {
    req.orderDetailsUpdateTrackingNumber = verifyOrderDetailsUpdateToken(token).trackingNumber;
    next();
  } catch {
    throw new AppError("Invalid or expired session — please verify your details again.", 401);
  }
}
