-- QueueEase minimal/configuration seed data
-- No demo users, services or counters are created.
-- Bootstrap the first administrator with:
--   npm run db:create-admin
-- Then create services and counters through the admin application.

INSERT INTO system_settings (setting_key, setting_value, label, description) VALUES
  ('system_name', 'QueueEase', 'System name', 'Name shown across the application.'),
  ('support_email', 'support@example.com', 'Support email', 'Contact address displayed to customers.'),
  ('default_service_minutes', '5', 'Default handling time', 'Fallback average minutes per customer when no completed history exists.'),
  ('allow_customer_cancel', 'true', 'Allow customer cancellation', 'Permit customers to cancel tokens that are still waiting.'),
  ('queue_refresh_seconds', '20', 'Live refresh interval', 'Fallback polling interval in seconds when realtime delivery is unavailable.')
ON DUPLICATE KEY UPDATE
  label = VALUES(label), description = VALUES(description);
