-- Tracks the sales team's manual follow-up on quotes that went quiet
-- without converting into an order (see modules/leads).
ALTER TABLE quotes
  ADD COLUMN follow_up_status text NOT NULL DEFAULT 'open'
    CHECK (follow_up_status IN ('open', 'contacted', 'resolved')),
  ADD COLUMN follow_up_note text,
  ADD COLUMN followed_up_at timestamptz;
