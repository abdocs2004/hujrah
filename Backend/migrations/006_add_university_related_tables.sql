USE `studystay`;

ALTER TABLE users
  ADD COLUMN university_id INT NULL,
  ADD COLUMN show_phone TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE properties
  ADD COLUMN university_id INT NULL;

ALTER TABLE posts
  ADD COLUMN university_id INT NULL;

UPDATE users u
JOIN universities un ON un.slug = 'cairo-university'
SET u.university_id = un.id
WHERE TRIM(u.university) = 'جامعة القاهرة';

UPDATE users u
JOIN universities un ON un.slug = 'ain-shams-university'
SET u.university_id = un.id
WHERE TRIM(u.university) = 'جامعة عين شمس';

UPDATE properties p
JOIN universities un ON un.slug = 'cairo-university'
SET p.university_id = un.id
WHERE TRIM(p.nearby_university) = 'جامعة القاهرة';

UPDATE properties p
JOIN universities un ON un.slug = 'helwan-university'
SET p.university_id = un.id
WHERE TRIM(p.nearby_university) = 'جامعة حلوان (العاصمة)';

UPDATE posts p
JOIN universities un ON un.slug = 'modern-academy-maadi'
SET p.university_id = un.id
WHERE LOWER(TRIM(p.university)) IN ('مودرن اكاديمى', 'مودرن أكاديمي');

ALTER TABLE users
  ADD CONSTRAINT fk_users_university
  FOREIGN KEY (university_id) REFERENCES universities(id) ON DELETE SET NULL;

ALTER TABLE properties
  ADD CONSTRAINT fk_properties_university
  FOREIGN KEY (university_id) REFERENCES universities(id) ON DELETE SET NULL;

ALTER TABLE posts
  ADD CONSTRAINT fk_posts_university
  FOREIGN KEY (university_id) REFERENCES universities(id) ON DELETE SET NULL;

CREATE INDEX idx_users_university ON users(university_id);
CREATE INDEX idx_properties_university_id ON properties(university_id);
CREATE INDEX idx_posts_university_id ON posts(university_id);

CREATE TABLE IF NOT EXISTS reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  reporter_id INT NOT NULL,
  reported_user_id INT NULL,
  post_id INT NULL,
  property_id INT NULL,
  reason VARCHAR(150) NOT NULL,
  details TEXT NULL,
  status ENUM('pending','reviewed','dismissed') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reports_reporter FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reports_reported_user FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE SET NULL,
  INDEX idx_reports_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS device_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  fcm_token VARCHAR(512) NOT NULL UNIQUE,
  device_type ENUM('android','ios','web') NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_device_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
