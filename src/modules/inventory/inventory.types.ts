import type { Material } from "@/modules/materials/materials.types";

export type StockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

export interface InventoryItem extends Material {
  status: StockStatus;
}

export function computeStockStatus(material: Material): StockStatus {
  if (material.availableStock <= 0) return "OUT_OF_STOCK";
  if (material.availableStock <= material.lowStockThreshold) return "LOW_STOCK";
  return "IN_STOCK";
}

export function toInventoryItem(material: Material): InventoryItem {
  return { ...material, status: computeStockStatus(material) };
}
