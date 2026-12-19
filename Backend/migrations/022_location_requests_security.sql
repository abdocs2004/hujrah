USE `studystay`;

-- ===== 1) الجامعات: إحداثيات لحساب المسافة =====
ALTER TABLE universities
  ADD COLUMN latitude DECIMAL(10,7) NULL AFTER city,
  ADD COLUMN longitude DECIMAL(10,7) NULL AFTER latitude;

UPDATE universities SET latitude = 29.9602000, longitude = 31.2569000 WHERE slug = 'modern-academy-maadi';
UPDATE universities SET latitude = 30.0262000, longitude = 31.2090000 WHERE slug = 'cairo-university';
UPDATE universities SET latitude = 29.8656000, longitude = 31.3178000 WHERE slug = 'helwan-university';
UPDATE universities SET latitude = 30.0731000, longitude = 31.2822000 WHERE slug = 'ain-shams-university';
UPDATE universities SET latitude = 30.0611000, longitude = 31.3310000 WHERE slug = 'al-azhar-university';

-- ===== 2) العقارات: المسافة، الجنس، الحذف الناعم، تعديل بعد الاعتماد =====
ALTER TABLE properties
  ADD COLUMN distance_km DECIMAL(6,2) NULL AFTER longitude,
  ADD COLUMN gender_policy ENUM('any','male','female') NOT NULL DEFAULT 'any' AFTER rental_type,
  ADD COLUMN deleted_at DATETIME NULL,
  ADD COLUMN last_edited_at DATETIME NULL,
  ADD COLUMN edit_resubmitted_at DATETIME NULL,
  ADD KEY idx_properties_deleted (deleted_at),
  ADD KEY idx_properties_geo (latitude, longitude);

-- ===== 3) المنشورات: حجم المجموعة =====
ALTER TABLE posts
  ADD COLUMN group_size INT NOT NULL DEFAULT 1 AFTER spots_available;

-- ===== 4) الإيجارات: السعر، الإنهاء المبكر =====
ALTER TABLE rentals
  ADD COLUMN rent_amount DECIMAL(10,2) NULL AFTER units_used,
  ADD COLUMN notes VARCHAR(500) NULL AFTER rent_amount,
  ADD COLUMN ended_early_at DATETIME NULL,
  ADD COLUMN ended_by INT NULL,
  ADD COLUMN end_reason VARCHAR(300) NULL;

CREATE TABLE rental_extensions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rental_id INT NOT NULL,
  proposed_by INT NOT NULL,
  new_end_date DATE NOT NULL,
  status ENUM('pending','accepted','rejected','cancelled','expired') NOT NULL DEFAULT 'pending',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  responded_at DATETIME NULL,
  KEY idx_ext_rental (rental_id, status),
  CONSTRAINT fk_ext_rental FOREIGN KEY (rental_id) REFERENCES rentals(id) ON DELETE CASCADE,
  CONSTRAINT fk_ext_user FOREIGN KEY (proposed_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== 5) طلبات الإيجار من الطالب =====
CREATE TABLE rental_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  property_id INT NOT NULL,
  student_id INT NOT NULL,
  units_requested INT NOT NULL DEFAULT 1,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  message VARCHAR(500) NULL,
  status ENUM('pending','approved','declined','cancelled','expired') NOT NULL DEFAULT 'pending',
  decline_reason VARCHAR(300) NULL,
  rental_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  responded_at DATETIME NULL,
  KEY idx_req_property (property_id, status),
  KEY idx_req_student (student_id, status),
  CONSTRAINT fk_req_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_req_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== 6) الإشعارات: نوع ورابط =====
ALTER TABLE notifications
  ADD COLUMN type VARCHAR(64) NULL AFTER body,
  ADD COLUMN link VARCHAR(255) NULL AFTER type;

-- ===== 7) المستخدمون: توثيق، حذف ناعم، تفضيلات =====
ALTER TABLE users
  ADD COLUMN verification_note VARCHAR(500) NULL,
  ADD COLUMN verification_requested_at DATETIME NULL,
  ADD COLUMN verified_at DATETIME NULL,
  ADD COLUMN suspension_reason VARCHAR(300) NULL,
  ADD COLUMN deleted_at DATETIME NULL,
  ADD COLUMN gender ENUM('male','female') NULL;

-- OTP لتغيير البريد
ALTER TABLE email_otps
  MODIFY purpose ENUM('verify_email','reset_password','change_email') NOT NULL,
  ADD COLUMN payload VARCHAR(255) NULL;

-- ===== 8) حظر المستخدمين في الشات =====
CREATE TABLE user_blocks (
  blocker_id INT NOT NULL,
  blocked_id INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT fk_block_a FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_block_b FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== 9) سجل إجراءات الأدمن =====
CREATE TABLE admin_audit_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  admin_id INT NULL,
  action VARCHAR(64) NOT NULL,
  target_type VARCHAR(32) NOT NULL,
  target_id INT NULL,
  reason VARCHAR(500) NULL,
  meta JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_created (created_at),
  KEY idx_audit_target (target_type, target_id),
  CONSTRAINT fk_audit_admin FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
