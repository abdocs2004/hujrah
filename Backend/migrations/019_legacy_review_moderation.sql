CREATE TABLE legacy_review_moderation (
  review_id INT NOT NULL PRIMARY KEY,
  removed_by INT NULL,
  removed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_legacy_review_moderation_admin (removed_by),
  CONSTRAINT fk_legacy_review_moderation_review
    FOREIGN KEY (review_id) REFERENCES reviews(id) ON DELETE CASCADE,
  CONSTRAINT fk_legacy_review_moderation_admin
    FOREIGN KEY (removed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
