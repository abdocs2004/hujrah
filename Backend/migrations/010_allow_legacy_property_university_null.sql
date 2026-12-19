-- The legacy text column is retained for compatibility but is no longer
-- written by the application after university_id became canonical.
ALTER TABLE properties
  MODIFY COLUMN nearby_university VARCHAR(150) NULL;
