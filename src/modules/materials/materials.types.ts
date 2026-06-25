export interface Material {
  id: string;
  name: string;
  category: string;
  gradeCode: string | null;
  unit: string;
  unitPrice: number;
  gstRatePercent: number;
  minOrderQty: number;
  weightPerUnitKg: number;
  totalStock: number;
  reservedStock: number;
  availableStock: number;
  lowStockThreshold: number;
  description: string;
  imageUrl: string | null;
  specifications: Record<string, unknown>;
  certifications: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MaterialRow {
  id: string;
  name: string;
  category: string;
  grade_code: string | null;
  unit: string;
  unit_price: string;
  gst_rate_percent: string;
  min_order_qty: string;
  weight_per_unit_kg: string;
  total_stock: string;
  reserved_stock: string;
  available_stock: string;
  low_stock_threshold: string;
  description: string;
  image_url: string | null;
  specifications: Record<string, unknown>;
  certifications: string[];
  created_at: string;
  updated_at: string;
}

export function mapMaterialRow(row: MaterialRow): Material {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    gradeCode: row.grade_code,
    unit: row.unit,
    unitPrice: Number(row.unit_price),
    gstRatePercent: Number(row.gst_rate_percent),
    minOrderQty: Number(row.min_order_qty),
    weightPerUnitKg: Number(row.weight_per_unit_kg),
    totalStock: Number(row.total_stock),
    reservedStock: Number(row.reserved_stock),
    availableStock: Number(row.available_stock),
    lowStockThreshold: Number(row.low_stock_threshold),
    description: row.description,
    imageUrl: row.image_url,
    specifications: row.specifications,
    certifications: row.certifications,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
