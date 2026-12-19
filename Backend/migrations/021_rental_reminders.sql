USE `studystay`;

ALTER TABLE properties
  ADD COLUMN needs_update_at DATETIME NULL AFTER availability_status;

UPDATE properties p
LEFT JOIN (
  SELECT property_id, MAX(updated_at) AS last_ended_at
  FROM rentals
  WHERE status = 'ended'
  GROUP BY property_id
) ended ON ended.property_id = p.id
SET p.needs_update_at = COALESCE(ended.last_ended_at, p.created_at)
WHERE p.availability_status = 'needs_update';

CREATE TABLE rental_reminders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rental_id INT NULL,
  property_id INT NULL,
  kind VARCHAR(64) NOT NULL,
  user_id INT NOT NULL,
  sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_rental_reminder (rental_id, kind, user_id),
  UNIQUE KEY uq_property_reminder (property_id, kind, user_id),
  KEY idx_rental_reminders_sent_at (sent_at),
  CONSTRAINT fk_rental_reminder_rental
    FOREIGN KEY (rental_id) REFERENCES rentals(id) ON DELETE CASCADE,
  CONSTRAINT fk_rental_reminder_property
    FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_rental_reminder_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_rental_reminder_subject CHECK (
    (rental_id IS NOT NULL AND property_id IS NULL)
    OR (rental_id IS NULL AND property_id IS NOT NULL)
  )
) ENGINE=InnoDB;

INSERT IGNORE INTO rental_reminders (rental_id, kind, user_id, sent_at)
SELECT r.id, 'reviews_revealed', q.user_id, MIN(q.created_at)
FROM email_queue q
JOIN rentals r
  ON r.id = CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(q.event_key, ':', 2), ':', -1) AS UNSIGNED)
WHERE q.event_key REGEXP '^rental_reviews_revealed:[0-9]+:[0-9]+$'
  AND r.reviews_revealed_at IS NOT NULL
GROUP BY r.id, q.user_id;
