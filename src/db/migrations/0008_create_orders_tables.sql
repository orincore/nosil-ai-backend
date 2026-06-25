-- Tracking number assigned at creation, when the order enters "Order
-- Received" (knowledge-base doc §7) — format ORN- + 10-digit sequence.
CREATE SEQUENCE tracking_number_seq START 1;

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_number text NOT NULL UNIQUE
    DEFAULT ('ORN-' || lpad(nextval('tracking_number_seq')::text, 10, '0')),
  quote_id uuid REFERENCES quotes(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'Order Received'
    CHECK (status IN ('Order Received', 'Processing', 'Packing', 'Shipped', 'Out For Delivery', 'Delivered', 'Cancelled')),
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  customer_phone text NOT NULL,
  delivery_address text NOT NULL,
  zone text NOT NULL CHECK (zone IN ('A', 'B', 'C')),
  subtotal numeric(14, 2) NOT NULL,
  discount_total numeric(14, 2) NOT NULL,
  discounted_subtotal numeric(14, 2) NOT NULL,
  gst_total numeric(14, 2) NOT NULL,
  shipping_cost numeric(14, 2) NOT NULL,
  final_total numeric(14, 2) NOT NULL,
  -- Prototype simulation (knowledge-base doc §5) — no real payment gateway;
  -- payment is confirmed instantly at order creation.
  payment_status text NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('pending', 'paid', 'failed')),
  payment_confirmed_at timestamptz,
  session_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE order_line_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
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

CREATE INDEX order_line_items_order_id_idx ON order_line_items (order_id);
CREATE INDEX orders_quote_id_idx ON orders (quote_id);
CREATE INDEX orders_tracking_number_idx ON orders (tracking_number);

CREATE TRIGGER orders_set_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();
