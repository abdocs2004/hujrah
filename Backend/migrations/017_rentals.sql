USE `studystay`;

ALTER TABLE properties
  ADD COLUMN rental_type ENUM('whole', 'per_room', 'per_bed') NOT NULL DEFAULT 'whole',
  ADD COLUMN total_units INT NOT NULL DEFAULT 1,
  ADD COLUMN availability_status ENUM('available', 'paused', 'rented', 'needs_update') NOT NULL DEFAULT 'available';

CREATE TABLE rentals (
  id INT AUTO_INCREMENT PRIMARY KEY,
  property_id INT NOT NULL,
  owner_id INT NOT NULL,
  source ENUM('platform', 'external') NOT NULL,
  status ENUM('pending', 'active', 'ended', 'cancelled', 'rejected', 'expired') NOT NULL,
  units_used INT NOT NULL DEFAULT 1,
  start_date DATE NULL,
  end_date DATE NULL,
  expires_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_rentals_property_status (property_id, status),
  KEY idx_rentals_status_end_date (status, end_date),
  CONSTRAINT fk_rentals_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_rentals_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE rental_tenants (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rental_id INT NOT NULL,
  student_id INT NOT NULL,
  status ENUM('pending', 'accepted', 'rejected') NOT NULL DEFAULT 'pending',
  responded_at DATETIME NULL,
  UNIQUE KEY uq_rental_tenant (rental_id, student_id),
  CONSTRAINT fk_rental_tenants_rental FOREIGN KEY (rental_id) REFERENCES rentals(id) ON DELETE CASCADE,
  CONSTRAINT fk_rental_tenants_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
