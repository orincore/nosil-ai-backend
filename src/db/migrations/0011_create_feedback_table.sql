-- Captured on quote rejection (knowledge-base doc §9). material_name/
-- quantity/quoted_total are a denormalized snapshot resolved server-side
-- from the quote at submission time — never trusted from the LLM, same
-- principle as everywhere else in this system: the model relays a reason
-- and an id it already has, the backend resolves the actual numbers.
CREATE TABLE feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reason text NOT NULL CHECK (reason IN ('price_too_high', 'delivery_time', 'specification_mismatch', 'other')),
  comment text,
  quote_id uuid REFERENCES quotes(id) ON DELETE SET NULL,
  material_id uuid REFERENCES materials(id) ON DELETE SET NULL,
  material_name text,
  quantity numeric(12, 2),
  quoted_total numeric(14, 2),
  session_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT other_reason_requires_comment
    CHECK (reason != 'other' OR (comment IS NOT NULL AND length(trim(comment)) > 0))
);

CREATE INDEX feedback_reason_idx ON feedback (reason);
CREATE INDEX feedback_quote_id_idx ON feedback (quote_id);
