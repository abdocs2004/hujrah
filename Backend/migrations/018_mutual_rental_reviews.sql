USE `studystay`;

ALTER TABLE rentals
  ADD COLUMN review_window_ends_at DATETIME NULL AFTER expires_at,
  ADD COLUMN reviews_revealed_at DATETIME NULL AFTER review_window_ends_at;

ALTER TABLE reports
  MODIFY COLUMN target_type ENUM('post', 'property', 'user', 'review') NOT NULL;

CREATE TABLE rental_reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rental_id INT NOT NULL,
  reviewer_id INT NOT NULL,
  reviewee_id INT NOT NULL,
  direction ENUM('student_to_owner', 'owner_to_student') NOT NULL,
  rating TINYINT NOT NULL,
  comment TEXT NULL,
  status ENUM('hidden', 'visible', 'removed') NOT NULL DEFAULT 'hidden',
  revealed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_rental_review_direction (rental_id, reviewer_id, reviewee_id),
  KEY idx_rental_reviews_reviewee_status (reviewee_id, status),
  KEY idx_rental_reviews_rental_status (rental_id, status),
  CONSTRAINT fk_rental_reviews_rental FOREIGN KEY (rental_id) REFERENCES rentals(id) ON DELETE CASCADE,
  CONSTRAINT fk_rental_reviews_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_rental_reviews_reviewee FOREIGN KEY (reviewee_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_rental_reviews_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB;
