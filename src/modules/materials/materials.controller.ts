import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { AppError } from "@/utils/AppError";
import {
  createMaterial,
  deleteMaterial,
  getMaterialById,
  listMaterials,
  updateMaterial,
} from "@/modules/materials/materials.service";

const materialBaseSchema = {
  name: z.string().min(1),
  category: z.string().min(1),
  gradeCode: z.string().nullable().optional(),
  unit: z.string().min(1),
  unitPrice: z.number().min(0),
  gstRatePercent: z.number().min(0).optional(),
  minOrderQty: z.number().gt(0).optional(),
  weightPerUnitKg: z.number().min(0).optional(),
  totalStock: z.number().min(0).optional(),
  reservedStock: z.number().min(0).optional(),
  lowStockThreshold: z.number().min(0).optional(),
  description: z.string().optional(),
  imageUrl: z.string().nullable().optional(),
  specifications: z.record(z.string(), z.unknown()).optional(),
  certifications: z.array(z.string()).optional(),
};

const createMaterialSchema = z.object(materialBaseSchema);
const updateMaterialSchema = z.object(materialBaseSchema).partial();

export async function listMaterialsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const materials = await listMaterials(category);
    res.status(200).json({ materials });
  } catch (err) {
    next(err);
  }
}

export async function getMaterialHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const material = await getMaterialById(req.params.id as string);
    res.status(200).json({ material });
  } catch (err) {
    next(err);
  }
}

export async function createMaterialHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = createMaterialSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Invalid material payload", 400);
    }
    const material = await createMaterial(parsed.data);
    res.status(201).json({ material });
  } catch (err) {
    next(err);
  }
}

export async function updateMaterialHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = updateMaterialSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Invalid material payload", 400);
    }
    const material = await updateMaterial(req.params.id as string, parsed.data);
    res.status(200).json({ material });
  } catch (err) {
    next(err);
  }
}

export async function deleteMaterialHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await deleteMaterial(req.params.id as string);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
