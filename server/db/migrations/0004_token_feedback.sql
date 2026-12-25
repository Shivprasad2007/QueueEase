-- 0004_token_feedback.sql
-- Customer service feedback: at most one rating/comment per completed token,
-- owned by the customer who generated the token.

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
