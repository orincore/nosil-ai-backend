-- Quotes are immutable snapshots: prices/discounts/GST are frozen at the
-- moment of generation, since the catalog's live price can change during
-- the 7-day validity window (knowledge-base doc §4.6). New quotes always
-- read the current live price; this table never updates that read.
CREATE SEQUENCE quote_number_seq START 1;

CREATE TABLE quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_number text NOT NULL UNIQUE
    DEFAULT ('QT-' || lpad(nextval('quote_number_seq')::text, 10, '0')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'converted', 'rejected')),
  zone text NOT NULL CHECK (zone IN ('A', 'B', 'C')),
  subtotal numeric(14, 2) NOT NULL,
  discount_total numeric(14, 2) NOT NULL,
  discounted_subtotal numeric(14, 2) NOT NULL,
  gst_total numeric(14, 2) NOT NULL,
  shipping_cost numeric(14, 2) NOT NULL,
  final_total numeric(14, 2) NOT NULL,
  total_weight_kg numeric(14, 3) NOT NULL,
  session_id text,
  valid_until timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE quote_line_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id uuid NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  material_id uuid REFERENCES materials(id) ON DELETE SET NULL,
  material_name text NOT NULL,
  grade_code text,
  unit text NOT NULL,
  unit_price numeric(12, 2) NOT NULL,
  quantity numeric(12, 2) NOT NULL,
  discount_percent numeric(5, 2) NOT NULL,
  discount_amount numeric(14, 2) NOT NULL,
  subtotal numeric(14, 2) NOT NULL,
  discounted_subtotal numeric(14, 2) NOT NULL,
  gst_rate_percent numeric(5, 2) NOT NULL,
  gst_amount numeric(14, 2) NOT NULL,
  line_weight_kg numeric(14, 3) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX quote_line_items_quote_id_idx ON quote_line_items (quote_id);
CREATE INDEX quotes_session_id_idx ON quotes (session_id);

CREATE TRIGGER quotes_set_updated_at
  BEFORE UPDATE ON quotes
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
