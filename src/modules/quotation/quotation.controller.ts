import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { AppError } from "@/utils/AppError";
import { generateQuote, getQuoteById } from "@/modules/quotation/quotation.service";

const generateQuoteSchema = z.object({
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        quantity: z.number().gt(0),
      }),
    )
    .min(1),
  deliveryAddress: z.object({
    addressLine: z.string().min(1),
    city: z.string().min(1),
    state: z.string().min(1),
    pincode: z.string().min(1),
    zone: z.enum(["A", "B", "C"]),
    nearestWarehouse: z.enum(["Mumbai", "Delhi"]),
  }),
  email: z.string().email(),
  name: z.string().min(1),
  phone: z.string().min(1),
});

export async function generateQuoteHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = generateQuoteSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Invalid quote request", 400);
    }
    const quote = await generateQuote(
      parsed.data.items,
      parsed.data.deliveryAddress,
      parsed.data.email,
      parsed.data.name,
      parsed.data.phone,
    );
    res.status(201).json({ quote });
  } catch (err) {
    next(err);
  }
}

export async function getQuoteHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const quote = await getQuoteById(req.params.id as string);
    res.status(200).json({ quote });
  } catch (err) {
    next(err);
  }
}
