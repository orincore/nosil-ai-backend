import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { AppError } from "@/utils/AppError";
import { listAbandonedLeads, updateLeadFollowUp } from "@/modules/leads/leads.service";

const updateLeadSchema = z.object({
  status: z.enum(["open", "contacted", "resolved"]),
  note: z.string().optional(),
});

export async function listLeadsHandler(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const leads = await listAbandonedLeads();
    res.status(200).json({ leads });
  } catch (err) {
    next(err);
  }
}

export async function updateLeadHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = updateLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Invalid lead update", 400);
    }
    const lead = await updateLeadFollowUp(req.params.id as string, parsed.data.status, parsed.data.note);
    res.status(200).json({ lead });
  } catch (err) {
    next(err);
  }
}
