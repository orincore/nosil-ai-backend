import { pool } from "@/config/db";
import { AppError } from "@/utils/AppError";
import { ingestMaterialDoc } from "@/rag/ingestion/ingestMaterialDoc";
import { mapMaterialRow, type Material, type MaterialRow } from "@/modules/materials/materials.types";

export interface MaterialInput {
  name: string;
  category: string;
  gradeCode?: string | null;
  unit: string;
  unitPrice: number;
  gstRatePercent?: number;
  minOrderQty?: number;
  weightPerUnitKg?: number;
  totalStock?: number;
  reservedStock?: number;
  lowStockThreshold?: number;
  description?: string;
  imageUrl?: string | null;
  specifications?: Record<string, unknown>;
  certifications?: string[];
}

export type MaterialUpdateInput = Partial<MaterialInput>;

export const COLUMNS = `
  id, name, category, grade_code, unit, unit_price, gst_rate_percent,
  min_order_qty, weight_per_unit_kg, total_stock, reserved_stock,
  available_stock, low_stock_threshold, description, image_url,
  specifications, certifications, created_at, updated_at
`;

export async function listMaterials(category?: string): Promise<Material[]> {
  const result = category
    ? await pool.query<MaterialRow>(
        `SELECT ${COLUMNS} FROM materials WHERE category = $1 ORDER BY name`,
        [category],
      )
    : await pool.query<MaterialRow>(`SELECT ${COLUMNS} FROM materials ORDER BY category, name`);

  return result.rows.map(mapMaterialRow);
}

/**
 * Fuzzy lookup by name or grade code — used by the checkInventory agent
 * tool, where the LLM passes whatever the customer called the material
 * ("CBS", "accelerator cbs", "TDQ antioxidant"). Matches per-word against
 * name+grade_code+category combined, so word order doesn't matter — e.g.
 * "CBS accelerator" still matches a material named "Accelerator CBS".
 *
 * An empty/omitted query means "browse everything" (the customer asked
 * something like "what do you have?") rather than "no results".
 */
export async function searchMaterials(query?: string, limit = 5): Promise<Material[]> {
  const trimmed = query?.trim() ?? "";

  if (!trimmed) {
    const result = await pool.query<MaterialRow>(
      `SELECT ${COLUMNS} FROM materials ORDER BY category, name LIMIT $1`,
      [limit],
    );
    return result.rows.map(mapMaterialRow);
  }

  const words = trimmed.split(/\s+/).map((word) => `%${word}%`);

  const result = await pool.query<MaterialRow>(
    `SELECT ${COLUMNS} FROM materials
     WHERE (name || ' ' || COALESCE(grade_code, '') || ' ' || category) ILIKE ALL ($1::text[])
     ORDER BY name
     LIMIT $2`,
    [words, limit],
  );
  return result.rows.map(mapMaterialRow);
}

export async function getMaterialById(id: string): Promise<Material> {
  const result = await pool.query<MaterialRow>(`SELECT ${COLUMNS} FROM materials WHERE id = $1`, [id]);
  const row = result.rows[0];
  if (!row) {
    throw new AppError("Material not found", 404);
  }
  return mapMaterialRow(row);
}

export async function createMaterial(input: MaterialInput): Promise<Material> {
  const totalStock = input.totalStock ?? 0;
  const reservedStock = input.reservedStock ?? 0;
  if (reservedStock > totalStock) {
    throw new AppError("reservedStock cannot exceed totalStock", 400);
  }

  const result = await pool.query<MaterialRow>(
    `INSERT INTO materials (
      name, category, grade_code, unit, unit_price, gst_rate_percent,
      min_order_qty, weight_per_unit_kg, total_stock, reserved_stock,
      low_stock_threshold, description, image_url, specifications, certifications
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
    RETURNING ${COLUMNS}`,
    [
      input.name,
      input.category,
      input.gradeCode ?? null,
      input.unit,
      input.unitPrice,
      input.gstRatePercent ?? 18,
      input.minOrderQty ?? 1,
      input.weightPerUnitKg ?? 1,
      totalStock,
      reservedStock,
      input.lowStockThreshold ?? 10,
      input.description ?? "",
      input.imageUrl ?? null,
      JSON.stringify(input.specifications ?? {}),
      input.certifications ?? [],
    ],
  );

  const row = result.rows[0];
  if (!row) {
    throw new AppError("Failed to create material", 500);
  }
  const created = mapMaterialRow(row);
  void ingestMaterialDoc(created);
  return created;
}

export async function updateMaterial(id: string, input: MaterialUpdateInput): Promise<Material> {
  const existing = await getMaterialById(id);

  const totalStock = input.totalStock ?? existing.totalStock;
  const reservedStock = input.reservedStock ?? existing.reservedStock;
  if (reservedStock > totalStock) {
    throw new AppError("reservedStock cannot exceed totalStock", 400);
  }

  const merged: MaterialInput = {
    name: input.name ?? existing.name,
    category: input.category ?? existing.category,
    gradeCode: input.gradeCode !== undefined ? input.gradeCode : existing.gradeCode,
    unit: input.unit ?? existing.unit,
    unitPrice: input.unitPrice ?? existing.unitPrice,
    gstRatePercent: input.gstRatePercent ?? existing.gstRatePercent,
    minOrderQty: input.minOrderQty ?? existing.minOrderQty,
    weightPerUnitKg: input.weightPerUnitKg ?? existing.weightPerUnitKg,
    totalStock,
    reservedStock,
    lowStockThreshold: input.lowStockThreshold ?? existing.lowStockThreshold,
    description: input.description ?? existing.description,
    imageUrl: input.imageUrl !== undefined ? input.imageUrl : existing.imageUrl,
    specifications: input.specifications ?? existing.specifications,
    certifications: input.certifications ?? existing.certifications,
  };

  const result = await pool.query<MaterialRow>(
    `UPDATE materials SET
      name = $1, category = $2, grade_code = $3, unit = $4, unit_price = $5,
      gst_rate_percent = $6, min_order_qty = $7, weight_per_unit_kg = $8,
      total_stock = $9, reserved_stock = $10, low_stock_threshold = $11,
      description = $12, image_url = $13, specifications = $14, certifications = $15
    WHERE id = $16
    RETURNING ${COLUMNS}`,
    [
      merged.name,
      merged.category,
      merged.gradeCode ?? null,
      merged.unit,
      merged.unitPrice,
      merged.gstRatePercent,
      merged.minOrderQty,
      merged.weightPerUnitKg,
      merged.totalStock,
      merged.reservedStock,
      merged.lowStockThreshold,
      merged.description,
      merged.imageUrl ?? null,
      JSON.stringify(merged.specifications ?? {}),
      merged.certifications ?? [],
      id,
    ],
  );

  const row = result.rows[0];
  if (!row) {
    throw new AppError("Material not found", 404);
  }
  const updated = mapMaterialRow(row);
  void ingestMaterialDoc(updated);
  return updated;
}

export async function deleteMaterial(id: string): Promise<void> {
  const result = await pool.query("DELETE FROM materials WHERE id = $1", [id]);
  if (result.rowCount === 0) {
    throw new AppError("Material not found", 404);
  }
}
