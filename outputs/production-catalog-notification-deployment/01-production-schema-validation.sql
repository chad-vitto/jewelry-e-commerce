-- READ ONLY. Run only after confirming the SQL Editor is connected to
-- production project vgqlqzjpwnckwvpubrvb.
-- This transaction is explicitly read-only and is rolled back at the end.
BEGIN TRANSACTION READ ONLY;

SELECT
  current_database() AS database_name,
  current_user AS inspecting_role,
  current_setting('server_version') AS server_version,
  current_setting('transaction_read_only') AS transaction_read_only;

WITH target_tables(schema_name, table_name) AS (
  VALUES
    ('public', 'products'),
    ('public', 'promotions'),
    ('public', 'wishlist'),
    ('public', 'profiles'),
    ('public', 'notifications'),
    ('public', 'notification_preferences'),
    ('public', 'device_tokens'),
    ('public', 'orders'),
    ('public', 'notification_push_deliveries'),
    ('public', 'catalog_notification_outbox')
)
SELECT
  t.schema_name,
  t.table_name,
  c.column_name,
  c.ordinal_position,
  c.data_type,
  c.udt_name,
  c.is_nullable,
  c.column_default
FROM target_tables t
LEFT JOIN information_schema.columns c
  ON c.table_schema = t.schema_name
 AND c.table_name = t.table_name
ORDER BY t.table_name, c.ordinal_position;

SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  con.conname AS constraint_name,
  con.contype AS constraint_type,
  pg_catalog.pg_get_constraintdef(con.oid, true) AS definition
FROM pg_catalog.pg_constraint con
JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'products', 'promotions', 'wishlist', 'profiles', 'notifications',
    'notification_preferences', 'device_tokens', 'orders',
    'notification_push_deliveries', 'catalog_notification_outbox'
  )
ORDER BY c.relname, con.conname;

SELECT schemaname, tablename, indexname, indexdef
FROM pg_catalog.pg_indexes
WHERE schemaname = 'public'
  AND tablename IN (
    'products', 'promotions', 'wishlist', 'profiles', 'notifications',
    'notification_preferences', 'device_tokens', 'orders',
    'notification_push_deliveries', 'catalog_notification_outbox'
  )
ORDER BY tablename, indexname;

SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  c.relrowsecurity AS row_level_security_enabled,
  c.relforcerowsecurity AS row_level_security_forced,
  p.policyname,
  p.permissive,
  p.roles,
  p.cmd,
  p.qual,
  p.with_check
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_catalog.pg_policies p
  ON p.schemaname = n.nspname
 AND p.tablename = c.relname
WHERE n.nspname = 'public'
  AND c.relname IN (
    'products', 'promotions', 'wishlist', 'profiles', 'notifications',
    'notification_preferences', 'device_tokens', 'orders',
    'notification_push_deliveries', 'catalog_notification_outbox'
  )
  AND c.relkind IN ('r', 'p', 'v', 'm')
ORDER BY c.relname, p.policyname;

SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE grantee.rolname END AS grantee,
  x.privilege_type,
  x.is_grantable
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
CROSS JOIN LATERAL pg_catalog.aclexplode(
  COALESCE(c.relacl, pg_catalog.acldefault('r', c.relowner))
) AS x
LEFT JOIN pg_catalog.pg_roles grantee ON grantee.oid = x.grantee
WHERE n.nspname = 'public'
  AND c.relname IN (
    'products', 'promotions', 'wishlist', 'profiles', 'notifications',
    'notification_preferences', 'device_tokens', 'orders',
    'notification_push_deliveries', 'catalog_notification_outbox'
  )
ORDER BY c.relname, grantee, x.privilege_type;

SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  t.tgname AS trigger_name,
  pg_catalog.pg_get_triggerdef(t.oid, true) AS trigger_definition,
  p.proname AS function_name,
  pg_catalog.pg_get_functiondef(p.oid) AS function_definition
FROM pg_catalog.pg_trigger t
JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
WHERE NOT t.tgisinternal
  AND n.nspname = 'public'
  AND c.relname IN (
    'products', 'promotions', 'wishlist', 'profiles', 'notifications',
    'device_tokens', 'orders'
  )
ORDER BY c.relname, t.tgname;

SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_arguments,
  p.prosecdef AS security_definer,
  pg_catalog.pg_get_userbyid(p.proowner) AS owner_name,
  pg_catalog.pg_get_functiondef(p.oid) AS function_definition
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'create_catalog_notification_events',
    'enqueue_catalog_notification_outbox',
    'claim_notification_push',
    'claim_catalog_notification_outbox',
    'complete_catalog_notification_outbox',
    'retry_catalog_notification_outbox',
    'publish_scheduled_promotions',
    'kick_catalog_notification_worker',
    'run_catalog_notification_schedule',
    'start_order_processing'
  )
ORDER BY p.proname, identity_arguments;

SELECT
  p.proname AS function_name,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_arguments,
  CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE grantee.rolname END AS grantee,
  x.privilege_type,
  x.is_grantable
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN LATERAL pg_catalog.aclexplode(
  COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))
) AS x
LEFT JOIN pg_catalog.pg_roles grantee ON grantee.oid = x.grantee
WHERE n.nspname = 'public'
  AND p.proname IN (
    'create_catalog_notification_events',
    'enqueue_catalog_notification_outbox',
    'claim_notification_push',
    'claim_catalog_notification_outbox',
    'complete_catalog_notification_outbox',
    'retry_catalog_notification_outbox',
    'publish_scheduled_promotions',
    'kick_catalog_notification_worker',
    'run_catalog_notification_schedule',
    'start_order_processing'
  )
ORDER BY p.proname, identity_arguments, grantee, x.privilege_type;

SELECT
  e.extname AS extension_name,
  e.extversion AS extension_version,
  n.nspname AS extension_schema
FROM pg_catalog.pg_extension e
JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
WHERE e.extname IN ('pg_cron', 'pg_net');

SELECT
  pg_catalog.to_regclass('cron.job') AS cron_job_relation,
  pg_catalog.to_regclass('vault.secrets') AS vault_secrets_relation,
  pg_catalog.to_regclass('vault.decrypted_secrets') AS vault_decrypted_secrets_relation;

-- Only if cron.job exists, inspect job metadata (never alter it):
-- SELECT jobid, jobname, schedule, command, active
-- FROM cron.job
-- WHERE jobname ILIKE '%catalog%notification%';
--
-- Only if vault.secrets exists, inspect names/metadata only. Never select
-- decrypted_secret, secret, or any secret value:
-- SELECT name, description, created_at, updated_at
-- FROM vault.secrets
-- WHERE name IN (
--   'catalog_notification_worker_url',
--   'catalog_notification_worker_secret'
-- );

ROLLBACK;
