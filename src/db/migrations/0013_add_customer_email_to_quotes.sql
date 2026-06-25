-- Quotes now require the customer's email up front (not just at order
-- time), so an open quote can be looked up again later and so a repeat
-- request for the same material under the same email can be detected
-- instead of silently issuing a duplicate quote.
ALTER TABLE quotes ADD COLUMN customer_email text;

CREATE INDEX quotes_customer_email_idx ON quotes (customer_email);
