import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { AppError } from "@/utils/AppError";
import { getAdminProfile, login } from "@/modules/auth/auth.service";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function loginHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("Email and password are required", 400);
    }

    const result = await login(parsed.data.email, parsed.data.password);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function meHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.admin) {
      throw new AppError("Unauthorized", 401);
    }
    const profile = await getAdminProfile(req.admin.sub);
    res.status(200).json({ admin: profile });
  } catch (err) {
    next(err);
  }
}
