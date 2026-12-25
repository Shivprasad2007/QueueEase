-- 0003_token_scans.sql
-- Audit log for QR token scans. Failures are recorded for diagnostics, while
-- success_guard enforces at most one successful scan per token and per nonce
-- without blocking multiple failure attempts.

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
