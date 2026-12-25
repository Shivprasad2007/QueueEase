-- QueueEase database schema (reference snapshot)
-- MySQL 8.0+ / 8.4 LTS
-- The executable schema is server/db/migrations/0001_baseline.sql.
-- Keep this file for readability and review; add a new migration for changes.
-- The database itself is created by server/scripts/setup-db.js.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  user_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  role ENUM('CUSTOMER', 'STAFF', 'ADMIN') NOT NULL DEFAULT 'CUSTOMER',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role),
  KEY idx_users_active (is_active),
  CONSTRAINT chk_users_phone CHECK (CHAR_LENGTH(phone) >= 7)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS refresh_tokens (
  token_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  family_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  user_agent VARCHAR(255) NOT NULL DEFAULT '',
  ip_address VARCHAR(64) NOT NULL DEFAULT '',
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  replaced_by_hash CHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME NULL,
  PRIMARY KEY (token_id),
  UNIQUE KEY uq_refresh_tokens_hash (token_hash),
  KEY idx_refresh_tokens_family (family_id, revoked_at),
  KEY idx_refresh_tokens_user (user_id, revoked_at),
  KEY idx_refresh_tokens_expiry (expires_at),
  CONSTRAINT fk_refresh_tokens_user
    FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS services (
  service_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  service_name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  prefix VARCHAR(4) NOT NULL,
  avg_service_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 5,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (service_id),
  UNIQUE KEY uq_services_name (service_name),
  UNIQUE KEY uq_services_prefix (prefix),
  KEY idx_services_active (is_active),
  CONSTRAINT chk_services_minutes CHECK (avg_service_minutes BETWEEN 1 AND 240)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS queues (
  queue_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  service_id INT UNSIGNED NOT NULL,
  queue_date DATE NOT NULL,
  status ENUM('OPEN', 'PAUSED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (queue_id),
  UNIQUE KEY uq_queues_service_date (service_id, queue_date),
  KEY idx_queues_date_status (queue_date, status),
  CONSTRAINT fk_queues_service FOREIGN KEY (service_id) REFERENCES services (service_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS counters (
  counter_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  counter_name VARCHAR(80) NOT NULL,
  service_id INT UNSIGNED NOT NULL,
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (counter_id),
  UNIQUE KEY uq_counters_name (counter_name),
  KEY idx_counters_service (service_id),
  CONSTRAINT fk_counters_service FOREIGN KEY (service_id) REFERENCES services (service_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS counter_staff (
  counter_id INT UNSIGNED NOT NULL,
  staff_id INT UNSIGNED NOT NULL,
  assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (counter_id, staff_id),
  KEY idx_counter_staff_staff (staff_id),
  CONSTRAINT fk_counter_staff_counter FOREIGN KEY (counter_id) REFERENCES counters (counter_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_counter_staff_staff FOREIGN KEY (staff_id) REFERENCES users (user_id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tokens (
  token_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  queue_id INT UNSIGNED NOT NULL,
  token_number INT UNSIGNED NOT NULL,
  token_label VARCHAR(12) NOT NULL,
  customer_id INT UNSIGNED NOT NULL,
  status ENUM('WAITING', 'CALLED', 'COMPLETED', 'CANCELLED', 'SKIPPED') NOT NULL DEFAULT 'WAITING',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  called_at DATETIME NULL,
  last_called_at DATETIME NULL,
  completed_at DATETIME NULL,
  cancelled_at DATETIME NULL,
  skipped_at DATETIME NULL,
  called_by INT UNSIGNED NULL,
  serving_counter_id INT UNSIGNED NULL,
  active_guard INT UNSIGNED GENERATED ALWAYS AS (
    CASE WHEN status IN ('WAITING', 'CALLED') THEN customer_id ELSE NULL END
  ) STORED,
  PRIMARY KEY (token_id),
  UNIQUE KEY uq_tokens_queue_number (queue_id, token_number),
  UNIQUE KEY uq_tokens_queue_active_customer (queue_id, active_guard),
  KEY idx_tokens_queue_status_number (queue_id, status, token_number),
  KEY idx_tokens_customer_created (customer_id, created_at),
  KEY idx_tokens_counter_status (serving_counter_id, status),
  KEY idx_tokens_created (created_at),
  CONSTRAINT chk_tokens_number CHECK (token_number >= 1),
  CONSTRAINT fk_tokens_queue FOREIGN KEY (queue_id) REFERENCES queues (queue_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_tokens_customer FOREIGN KEY (customer_id) REFERENCES users (user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_tokens_called_by FOREIGN KEY (called_by) REFERENCES users (user_id)
    ON UPDATE RESTRICT ON DELETE SET NULL,
  CONSTRAINT fk_tokens_counter FOREIGN KEY (serving_counter_id) REFERENCES counters (counter_id)
    ON UPDATE RESTRICT ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS token_scans (
  scan_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_id INT UNSIGNED NOT NULL,
  scanned_by INT UNSIGNED NOT NULL,
  nonce CHAR(32) NULL,
  result ENUM('SUCCESS', 'FAILURE') NOT NULL,
  failure_reason VARCHAR(64) NULL,
  scanned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  success_guard TINYINT UNSIGNED GENERATED ALWAYS AS (
    CASE WHEN result = 'SUCCESS' THEN 1 ELSE NULL END
  ) STORED,
  PRIMARY KEY (scan_id),
  UNIQUE KEY uq_token_scans_success_token (token_id, success_guard),
  UNIQUE KEY uq_token_scans_success_nonce (nonce, success_guard),
  KEY idx_token_scans_token_time (token_id, scanned_at),
  KEY idx_token_scans_by_time (scanned_by, scanned_at),
  CONSTRAINT fk_token_scans_token
    FOREIGN KEY (token_id) REFERENCES tokens (token_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_token_scans_user
    FOREIGN KEY (scanned_by) REFERENCES users (user_id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS token_history (
  history_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_id INT UNSIGNED NOT NULL,
  from_status ENUM('WAITING', 'CALLED', 'COMPLETED', 'CANCELLED', 'SKIPPED') NULL,
  to_status ENUM('WAITING', 'CALLED', 'COMPLETED', 'CANCELLED', 'SKIPPED') NOT NULL,
  action VARCHAR(40) NOT NULL,
  performed_by INT UNSIGNED NULL,
  notes VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (history_id),
  KEY idx_history_token_created (token_id, created_at),
  CONSTRAINT fk_history_token FOREIGN KEY (token_id) REFERENCES tokens (token_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_history_user FOREIGN KEY (performed_by) REFERENCES users (user_id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  notification_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  token_id INT UNSIGNED NULL,
  title VARCHAR(120) NOT NULL,
  message VARCHAR(500) NOT NULL,
  type ENUM('TOKEN', 'QUEUE', 'SYSTEM') NOT NULL DEFAULT 'TOKEN',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at DATETIME NULL,
  PRIMARY KEY (notification_id),
  KEY idx_notifications_user_read (user_id, is_read, sent_at),
  KEY idx_notifications_token (token_id),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users (user_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_notifications_token FOREIGN KEY (token_id) REFERENCES tokens (token_id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS token_feedback (
  feedback_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  token_id INT UNSIGNED NOT NULL,
  customer_id INT UNSIGNED NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  comment VARCHAR(1000) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (feedback_id),
  UNIQUE KEY uq_feedback_token (token_id),
  KEY idx_feedback_customer_created (customer_id, created_at),
  KEY idx_feedback_rating_created (rating, created_at),
  KEY idx_feedback_created (created_at),
  CONSTRAINT chk_feedback_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_feedback_token FOREIGN KEY (token_id) REFERENCES tokens (token_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_feedback_customer FOREIGN KEY (customer_id) REFERENCES users (user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS system_settings (
  setting_key VARCHAR(64) NOT NULL,
  setting_value VARCHAR(255) NOT NULL,
  label VARCHAR(120) NOT NULL,
  description VARCHAR(255) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by INT UNSIGNED NULL,
  PRIMARY KEY (setting_key),
  CONSTRAINT fk_settings_user FOREIGN KEY (updated_by) REFERENCES users (user_id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
