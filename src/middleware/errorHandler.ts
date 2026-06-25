import type { NextFunction, Request, Response } from "express";
import { AppError } from "@/utils/AppError";
import { logger } from "@/utils/logger";

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const isAppError = err instanceof AppError;
  const statusCode = isAppError ? err.statusCode : 500;
  const message = err instanceof Error ? err.message : "Internal server error";

  if (!isAppError || statusCode >= 500) {
    logger.error({ err, path: req.originalUrl, method: req.method }, message);
  } else {
    logger.warn({ path: req.originalUrl, method: req.method }, message);
  }

  res.status(statusCode).json({
    error: {
      message,
    },
  });
}
