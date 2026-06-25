-- Schema per backend/src/rag/knowledge-base/sales-sop-and-pricing-policy.md §2
-- available_stock is a generated column (total_stock - reserved_stock) so it
-- can never drift from the two source-of-truth columns (§6 Inventory Policy).
CREATE TABLE materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL,
  grade_code text,
  unit text NOT NULL,
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  gst_rate_percent numeric(5, 2) NOT NULL DEFAULT 18,
  min_order_qty numeric(12, 2) NOT NULL DEFAULT 1 CHECK (min_order_qty > 0),
  weight_per_unit_kg numeric(12, 3) NOT NULL DEFAULT 1 CHECK (weight_per_unit_kg >= 0),
  total_stock numeric(12, 2) NOT NULL DEFAULT 0 CHECK (total_stock >= 0),
  reserved_stock numeric(12, 2) NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
  available_stock numeric(12, 2) GENERATED ALWAYS AS (total_stock - reserved_stock) STORED,
  specifications jsonb NOT NULL DEFAULT '{}'::jsonb,
  certifications text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reserved_not_over_total CHECK (reserved_stock <= total_stock)
);

CREATE INDEX materials_category_idx ON materials (category);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER materials_set_updated_at
  BEFORE UPDATE ON materials
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
