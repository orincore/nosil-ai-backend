ALTER TABLE materials
  ADD COLUMN description text NOT NULL DEFAULT '',
  ADD COLUMN image_url text;
