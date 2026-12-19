USE `studystay`;

ALTER TABLE users
  ADD COLUMN email_notifications TINYINT(1) NOT NULL DEFAULT 1;

CREATE TABLE email_queue (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  to_email VARCHAR(255) NOT NULL,
  event_key VARCHAR(190) NOT NULL,
  template VARCHAR(100) NOT NULL,
  payload JSON NOT NULL,
  status ENUM('pending', 'sent', 'failed', 'skipped') NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  last_error VARCHAR(255) NULL,
  send_after DATETIME NOT NULL,
  sent_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_email_queue_user_event (user_id, event_key),
  KEY idx_email_queue_status_send_after (status, send_after),
  CONSTRAINT fk_email_queue_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
