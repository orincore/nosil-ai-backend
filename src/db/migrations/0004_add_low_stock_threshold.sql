ALTER TABLE materials
  ADD COLUMN low_stock_threshold numeric(12, 2) NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0);
