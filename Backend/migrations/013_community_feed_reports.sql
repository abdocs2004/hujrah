USE `studystay`;

ALTER TABLE posts
  ADD COLUMN post_type ENUM('have_room', 'need_room') NOT NULL DEFAULT 'need_room' AFTER student_id,
  ADD COLUMN show_phone TINYINT(1) NOT NULL DEFAULT 0 AFTER post_type,
  ADD COLUMN spots_available INT NULL AFTER show_phone,
  ADD COLUMN gender_preference ENUM('any', 'male', 'female') NOT NULL DEFAULT 'any' AFTER spots_available;

UPDATE posts
SET post_type = 'need_room',
    approval_status = 'approved'
WHERE post_type IS NULL OR approval_status <> 'approved';

ALTER TABLE posts
  MODIFY status ENUM('active', 'closed', 'hidden') NOT NULL DEFAULT 'active',
  MODIFY approval_status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'approved',
  ADD KEY idx_posts_community (university_id, post_type, status, created_at);

ALTER TABLE reports
  ADD COLUMN target_type ENUM('post', 'property', 'user') NOT NULL AFTER reporter_id,
  ADD COLUMN reviewed_by INT NULL AFTER status,
  ADD COLUMN reviewed_at DATETIME NULL AFTER reviewed_by,
  ADD COLUMN target_key VARCHAR(100) NOT NULL,
  MODIFY reason ENUM('spam', 'fake', 'inappropriate', 'scam', 'other') NOT NULL,
  ADD UNIQUE KEY uq_reports_reporter_target (reporter_id, target_key);

ALTER TABLE reports
  ADD CONSTRAINT fk_reports_reviewed_by
  FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL;
