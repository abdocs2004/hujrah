ALTER TABLE property_images
  ADD COLUMN image_hash CHAR(64) NULL AFTER public_id,
  ADD COLUMN archived_at DATETIME NULL AFTER image_hash,
  ADD KEY idx_property_images_property_archived (property_id, archived_at);

ALTER TABLE properties
  ADD COLUMN republish_count INT NOT NULL DEFAULT 0 AFTER availability_status,
  ADD COLUMN republish_requested_at DATETIME NULL AFTER republish_count,
  ADD COLUMN republish_snapshot JSON NULL AFTER republish_requested_at;
