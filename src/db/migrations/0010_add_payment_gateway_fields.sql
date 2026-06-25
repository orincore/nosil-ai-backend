-- Supports a dummy payment gateway step: orders are created with
-- payment_status='pending' (stock already reserved, per knowledge-base
-- doc §6), then explicitly confirmed or failed via a separate simulated
-- gateway call — never decided by the LLM.
ALTER TABLE orders
  ADD COLUMN payment_reference text,
  ADD COLUMN payment_failure_reason text;
