-- Name and phone now captured at quote time (alongside the email and
-- delivery address already on quotes — see migrations 0013/0014), so
-- order creation no longer has to ask for them again.
ALTER TABLE quotes
  ADD COLUMN customer_name text,
  ADD COLUMN customer_phone text;
