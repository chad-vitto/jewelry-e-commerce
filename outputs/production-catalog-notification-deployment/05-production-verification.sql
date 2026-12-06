-- READ ONLY post-deployment checks. Confirm the selected project is
-- vgqlqzjpwnckwvpubrvb before running. No secrets are selected.
BEGIN TRANSACTION READ ONLY;

SELECT
  current_database() AS database_name,
  current_user AS inspecting_role,
  current_setting('transaction_read_only') AS transaction_read_only;

SELECT
  object_name,
  pg_catalog.to_regclass(object_name) AS resolved_relation
FROM (
  VALUES
    ('public.notifications'),
    ('public.notification_preferences'),
    ('public.device_tokens'),
    ('public.notification_push_deliveries'),
    ('public.catalog_notification_outbox')
) AS expected(object_name);

SELECT
  table_name,
  column_name,
  data_type,
  udt_name,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN (
    'notifications',
    'notification_preferences',
    'device_tokens',
    'notification_push_deliveries',
    'catalog_notification_outbox'
  )
ORDER BY table_name, ordinal_position;

SELECT
  c.relname AS table_name,
  c.relrowsecurity AS row_level_security_enabled,
  c.relforcerowsecurity AS row_level_security_forced,
  p.policyname,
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
    'notifications',
    'notification_push_deliveries',
    'catalog_notification_outbox'
  )
  AND c.relkind IN ('r', 'p')
ORDER BY c.relname, p.policyname;

SELECT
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
    'notifications',
    'notification_push_deliveries',
    'catalog_notification_outbox'
  )
ORDER BY c.relname, grantee, x.privilege_type;

SELECT
  c.relname AS table_name,
  con.conname AS constraint_name,
  con.contype AS constraint_type,
  pg_catalog.pg_get_constraintdef(con.oid, true) AS definition
FROM pg_catalog.pg_constraint con
JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'notifications',
    'notification_push_deliveries',
    'catalog_notification_outbox'
  )
ORDER BY c.relname, con.conname;

SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  t.tgname AS trigger_name,
  t.tgenabled AS enabled_state,
  pg_catalog.pg_get_triggerdef(t.oid, true) AS trigger_definition,
  p.proname AS function_name
FROM pg_catalog.pg_trigger t
JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
WHERE NOT t.tgisinternal
  AND n.nspname = 'public'
  AND t.tgname IN (
    'trigger_promotion_notification_events',
    'trigger_product_notification_events',
    'trigger_catalog_notification_outbox'
  )
ORDER BY c.relname, t.tgname;

SELECT
  p.proname AS function_name,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_arguments,
  pg_catalog.pg_get_function_result(p.oid) AS result_type,
  p.prosecdef AS security_definer,
  pg_catalog.pg_get_userbyid(p.proowner) AS owner_name,
  p.proacl AS access_control
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'claim_notification_push',
    'claim_catalog_notification_outbox',
    'complete_catalog_notification_outbox',
    'retry_catalog_notification_outbox',
    'publish_scheduled_promotions',
    'kick_catalog_notification_worker',
    'run_catalog_notification_schedule'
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
    'claim_notification_push',
    'claim_catalog_notification_outbox',
    'complete_catalog_notification_outbox',
    'retry_catalog_notification_outbox',
    'publish_scheduled_promotions',
    'kick_catalog_notification_worker',
    'run_catalog_notification_schedule'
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

-- If cron.job exists, inspect only the proposed production job metadata:
-- SELECT jobid, jobname, schedule, command, active
-- FROM cron.job
-- WHERE jobname = 'production-catalog-notification-outbox';
--
-- If vault.secrets exists, verify required names only; never select secret
-- values:
-- SELECT name, description, created_at, updated_at
-- FROM vault.secrets
-- WHERE name IN (
--   'catalog_notification_worker_url',
--   'catalog_notification_worker_secret'
-- );

ROLLBACK;
