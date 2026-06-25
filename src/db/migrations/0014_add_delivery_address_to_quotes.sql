-- Delivery zone is no longer picked manually by the customer — it's
-- resolved automatically from a verified address (verifyDeliveryAddress
-- tool / modules/shipping). Quotes now carry the verified address that
-- produced their zone, so order creation can reuse it instead of asking
-- the customer to re-type it.
ALTER TABLE quotes
  ADD COLUMN delivery_address_line text,
  ADD COLUMN delivery_city text,
  ADD COLUMN delivery_state text,
  ADD COLUMN delivery_pincode text,
  ADD COLUMN nearest_warehouse text CHECK (nearest_warehouse IN ('Mumbai', 'Delhi'));
