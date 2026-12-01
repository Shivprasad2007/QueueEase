-- QueueEase demonstration seed data (demo profile)
-- These are intentionally public demo credentials for an academic project.
-- Change or remove them before any real deployment.
-- For a non-demo database use seed.minimal.sql plus scripts/create-admin.js.

INSERT INTO users (name, email, password_hash, phone, role, is_active) VALUES
  ('System Administrator', 'admin@queueease.local', '$2a$10$hHTST8o/.uF0GQcW5OeW5ek3yog1v6a89wQU/oVES/PD65ALvcAcW', '+91 90000 00001', 'ADMIN', 1),
  ('Ananya Rao', 'staff@queueease.local', '$2a$10$nu4DqXr8l58jISpFf/x2guM5HCLjGUFvxRjvr2t/FCQuMY9VznryC', '+91 90000 00002', 'STAFF', 1),
  ('Rohan Mehta', 'staff2@queueease.local', '$2a$10$nu4DqXr8l58jISpFf/x2guM5HCLjGUFvxRjvr2t/FCQuMY9VznryC', '+91 90000 00003', 'STAFF', 1),
  ('Demo Customer', 'demo@queueease.local', '$2a$10$pSrzfp2B00oXaEIGWg50COwWIVaseEsaJVUpsLbyCqqY/xBLJBTv2', '+91 90000 00004', 'CUSTOMER', 1),
  ('Priya Sharma', 'priya@queueease.local', '$2a$10$Ugvv07Ivujz9yW0p7u4eduCEaBnxY83A4RjSP8/CD1pjSckkf1s3S', '+91 90000 00005', 'CUSTOMER', 1),
  ('Arjun Patel', 'arjun@queueease.local', '$2a$10$zBQKSu4SdEIN9lStLhYfwe8vs4uyspcMWy9GMHaQyfwtMjVkdqYD6', '+91 90000 00006', 'CUSTOMER', 1)
ON DUPLICATE KEY UPDATE
  name = VALUES(name), phone = VALUES(phone), password_hash = VALUES(password_hash), role = VALUES(role);

INSERT INTO services (service_name, description, prefix, avg_service_minutes, is_active) VALUES
  ('General Inquiry', 'Information desk for general questions, directions and institutional assistance.', 'GEN', 5, 1),
  ('Account Services', 'New accounts, profile updates, documentation and account verification.', 'ACC', 8, 1),
  ('Billing & Payments', 'Bill enquiries, fee payments, receipts and payment reconciliation.', 'BIL', 6, 1),
  ('Technical Support', 'Assistance with portals, devices, connectivity and software access.', 'TEC', 12, 1)
ON DUPLICATE KEY UPDATE
  description = VALUES(description), prefix = VALUES(prefix),
  avg_service_minutes = VALUES(avg_service_minutes), is_active = VALUES(is_active);

INSERT INTO counters (counter_name, service_id, is_available, is_active)
SELECT 'Counter 1 — General', service_id, 1, 1 FROM services WHERE service_name = 'General Inquiry'
ON DUPLICATE KEY UPDATE service_id = VALUES(service_id);

INSERT INTO counters (counter_name, service_id, is_available, is_active)
SELECT 'Counter 2 — Accounts', service_id, 1, 1 FROM services WHERE service_name = 'Account Services'
ON DUPLICATE KEY UPDATE service_id = VALUES(service_id);

INSERT INTO counters (counter_name, service_id, is_available, is_active)
SELECT 'Counter 3 — Billing', service_id, 1, 1 FROM services WHERE service_name = 'Billing & Payments'
ON DUPLICATE KEY UPDATE service_id = VALUES(service_id);

INSERT INTO counters (counter_name, service_id, is_available, is_active)
SELECT 'Counter 4 — Technical', service_id, 1, 1 FROM services WHERE service_name = 'Technical Support'
ON DUPLICATE KEY UPDATE service_id = VALUES(service_id);

INSERT IGNORE INTO counter_staff (counter_id, staff_id)
SELECT c.counter_id, u.user_id
FROM counters c
JOIN users u ON u.email = 'staff@queueease.local'
WHERE c.counter_name IN ('Counter 1 — General', 'Counter 2 — Accounts');

INSERT IGNORE INTO counter_staff (counter_id, staff_id)
SELECT c.counter_id, u.user_id
FROM counters c
JOIN users u ON u.email = 'staff2@queueease.local'
WHERE c.counter_name IN ('Counter 3 — Billing', 'Counter 4 — Technical');

INSERT INTO system_settings (setting_key, setting_value, label, description) VALUES
  ('system_name', 'QueueEase', 'System name', 'Name shown across the application.'),
  ('support_email', 'support@queueease.local', 'Support email', 'Contact address displayed to customers.'),
  ('default_service_minutes', '5', 'Default handling time', 'Fallback average minutes per customer when no completed history exists.'),
  ('allow_customer_cancel', 'true', 'Allow customer cancellation', 'Permit customers to cancel tokens that are still waiting.'),
  ('queue_refresh_seconds', '20', 'Live refresh interval', 'Fallback polling interval in seconds when realtime delivery is unavailable.')
ON DUPLICATE KEY UPDATE
  label = VALUES(label), description = VALUES(description);
