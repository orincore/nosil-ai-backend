import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { AppError } from "@/utils/AppError";
import {
  listInventory,
  receiveStock,
  releaseStock,
  reserveStock,
  setTotalStock,
} from "@/modules/inventory/inventory.service";

const quantitySchema = z.object({ quantity: z.number().gt(0) });
const totalStockSchema = z.object({ totalStock: z.number().min(0) });

export async function listInventoryHandler(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const inventory = await listInventory();
    res.status(200).json({ inventory });
  } catch (err) {
    next(err);
  }
}

export async function receiveStockHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = quantitySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("quantity must be a positive number", 400);
    }
    const material = await receiveStock(req.params.id as string, parsed.data.quantity);
    res.status(200).json({ material });
  } catch (err) {
    next(err);
  }
}

export async function adjustStockHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = totalStockSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("totalStock must be a non-negative number", 400);
    }
    const material = await setTotalStock(req.params.id as string, parsed.data.totalStock);
    res.status(200).json({ material });
  } catch (err) {
    next(err);
  }
}

export async function reserveStockHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = quantitySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("quantity must be a positive number", 400);
    }
    const material = await reserveStock(req.params.id as string, parsed.data.quantity);
    res.status(200).json({ material });
  } catch (err) {
    next(err);
  }
}

export async function releaseStockHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = quantitySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError("quantity must be a positive number", 400);
    }
    const material = await releaseStock(req.params.id as string, parsed.data.quantity);
    res.status(200).json({ material });
  } catch (err) {
    next(err);
  }
}
