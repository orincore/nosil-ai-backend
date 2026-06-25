import type { Pool, PoolClient } from "pg";
import { pool } from "@/config/db";
import { AppError } from "@/utils/AppError";
import { getMaterialById, listMaterials, COLUMNS } from "@/modules/materials/materials.service";
import { mapMaterialRow, type Material, type MaterialRow } from "@/modules/materials/materials.types";
import { toInventoryItem, type InventoryItem } from "@/modules/inventory/inventory.types";

/** Accepts either the shared pool or a transaction-scoped client, so order
 * creation can reserve stock for multiple line items atomically within its
 * own BEGIN/COMMIT — see orders.service.ts. */
type Executor = Pool | PoolClient;

export async function listInventory(): Promise<InventoryItem[]> {
  const materials = await listMaterials();
  return materials.map(toInventoryItem);
}

/**
 * Atomically reserves stock for an accepted order. The WHERE clause re-checks
 * available stock (total_stock - reserved_stock) at the moment of the UPDATE
 * itself, so concurrent requests serialize correctly via Postgres row-level
 * locking — no separate SELECT ... FOR UPDATE transaction is needed.
 */
export async function reserveStock(
  materialId: string,
  quantity: number,
  executor: Executor = pool,
): Promise<Material> {
  if (quantity <= 0) {
    throw new AppError("Quantity must be positive", 400);
  }

  const result = await executor.query<MaterialRow>(
    `UPDATE materials
     SET reserved_stock = reserved_stock + $1
     WHERE id = $2 AND (total_stock - reserved_stock) >= $1
     RETURNING ${COLUMNS}`,
    [quantity, materialId],
  );

  const row = result.rows[0];
  if (row) return mapMaterialRow(row);

  const existing = await getMaterialById(materialId);
  throw new AppError(
    `Insufficient available stock for ${existing.name}: requested ${quantity}, available ${existing.availableStock}`,
    409,
  );
}

export async function releaseStock(
  materialId: string,
  quantity: number,
  executor: Executor = pool,
): Promise<Material> {
  if (quantity <= 0) {
    throw new AppError("Quantity must be positive", 400);
  }

  const result = await executor.query<MaterialRow>(
    `UPDATE materials
     SET reserved_stock = GREATEST(reserved_stock - $1, 0)
     WHERE id = $2
     RETURNING ${COLUMNS}`,
    [quantity, materialId],
  );

  const row = result.rows[0];
  if (!row) {
    throw new AppError("Material not found", 404);
  }
  return mapMaterialRow(row);
}

export async function receiveStock(materialId: string, quantity: number): Promise<Material> {
  if (quantity <= 0) {
    throw new AppError("Quantity must be positive", 400);
  }

  const result = await pool.query<MaterialRow>(
    `UPDATE materials SET total_stock = total_stock + $1 WHERE id = $2 RETURNING ${COLUMNS}`,
    [quantity, materialId],
  );

  const row = result.rows[0];
  if (!row) {
    throw new AppError("Material not found", 404);
  }
  return mapMaterialRow(row);
}

export async function setTotalStock(materialId: string, totalStock: number): Promise<Material> {
  if (totalStock < 0) {
    throw new AppError("totalStock cannot be negative", 400);
  }

  const result = await pool.query<MaterialRow>(
    `UPDATE materials
     SET total_stock = $1
     WHERE id = $2 AND reserved_stock <= $1
     RETURNING ${COLUMNS}`,
    [totalStock, materialId],
  );

  const row = result.rows[0];
  if (row) return mapMaterialRow(row);

  const existing = await getMaterialById(materialId);
  throw new AppError(
    `New totalStock (${totalStock}) cannot be less than reservedStock (${existing.reservedStock})`,
    400,
  );
}
