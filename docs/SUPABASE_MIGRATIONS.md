# Supabase migration workflow

The workflow never applies production SQL through the Dashboard. Dashboard edits are not a substitute for versioned migration history.

## Status and ledger completeness

Run:

```powershell
npm run supabase:status
```

Status reports local file validation even when it fails, then runs two read-only checks against the linked project:

1. `supabase migration list --linked --output-format json` compares local and remote versions.
2. `supabase db query --linked --output json` reads every `supabase_migrations.schema_migrations.version` with a window count. The count detects truncated/incomplete query output. The workflow compares this complete-ledger result to the migration-list result; any mismatch, malformed payload, invalid row, or connection error is a failure.

CLI `2.117.0` migration-list output in the VS Code agent environment was observed on stdout as:

```json
{"migrations":[{"local":"20260531","remote":"20260531","time":"20260531"}],"message":"Migrations listed"}
```

No output-format argument was needed for that invocation. Stderr contained progress and the CLI update notice, not the JSON payload. The workflow explicitly requests JSON and accepts both this observed top-level payload and the documented `{type:"success",message:"Migrations listed",data:{migrations:[...]}}` envelope. Stdout and stderr are captured separately; diagnostics are redacted before display.

Migration-list versions with only `local` populated are pending remotely; versions with only `remote` populated are remote-only. A malformed numeric version such as `20260531` is still displayed and reported invalid against the repository's 14-digit timestamp convention.

The pinned CLI's merge formatter skips non-numeric and out-of-range versions. Thus migration-list output alone cannot establish that the ledger is complete. The read-only table query is the authoritative completeness check; CLI-list/query disagreement blocks approval and push. No `migration repair`, `db reset`, `db pull`, or `db diff` command is run by this workflow.

## Push safeguards

Do not push while local validation fails, the remote query is unavailable or incomplete, versions are invalid/ambiguous, or remote-only entries remain unresolved.

After a clean status, review every pending local SQL file and the linked project ref. Copy the exact approval token printed by status, then explicitly confirm:

```powershell
$env:SUPABASE_MIGRATION_HISTORY_APPROVED = '<exact token from the reviewed status report>'
$env:SUPABASE_CONFIRM_PUSH = '1'
npm run supabase:push
Remove-Item Env:SUPABASE_CONFIRM_PUSH
Remove-Item Env:SUPABASE_MIGRATION_HISTORY_APPROVED
```

`supabase:push` repeats local validation and both remote read-only checks immediately before pushing. Its approval token is bound to the project ref, every local migration filename/version/content hash, the remote version set, and the pending set. Any changed snapshot invalidates approval. A reviewed local-only migration is allowed to be applied; remote-only and invalid versions have no approval override. Both environment variables are required; do not put them in `.env`.

The CLI is pinned to `2.117.0` in the workflow. The only write command the workflow can execute is `supabase db push --linked`, and only after all gates pass. Tests inject mocked CLI responses and never contact Supabase.

## Existing historical discrepancies

The complete read-only ledger query captured on 2026-11-06 returned 16 remote versions. After restoring the original profile-RLS source from Git, the repository contains 18 migration files. Fourteen valid versions match, `20260531` is present on both sides but invalid, `20260718000000` is remote-only, and three versions are local-only:

| Version | Local file | Remote ledger | Finding |
|---|---|---|---|
| `20260531` | `20260531_003_storage_buckets.sql` (empty; invalid 8-digit version) | Present | Invalid no-op source; execution provenance unknown |
| `20260531052520` | `20260531052520_002_production_schema_refinements.sql` | Present | Recorded remotely; SQL was later modified in Git |
| `20260531052521` | `20260531052521_003_storage_buckets.sql` | Present | Matched |
| `20260531052522` | `20260531052522_004_profile_rls_policies.sql` (restored byte-for-byte from `eb2f1e1`) | Present | Source/version now match; current policies were subsequently replaced, and execution provenance remains unknown |
| `20260531052523` | `20260531052523_005_fix_profile_rls_policies.sql` | Present | Matched |
| `20260531052524` | `20260531052524_006_relax_profile_insert_policy.sql` | Present | Matched |
| `20260531052525` | `20260531052525_007_simplify_profile_policies.sql` | Present | Matched |
| `20260531052526` | `20260531052526_008_admin_profile_policies.sql` | Present | Matched |
| `20260531052527` | `20260531052527_009_fix_profile_recursion.sql` | Present | Matched |
| `20260531052528` | `20260531052528_010_fix_storage_policies.sql` | Present | Matched |
| `20260601105000` | `20260601105000_011_product_images_insert_policy.sql` | Present | Matched |
| `20260601110700` | `20260601110700_012_fix_storage_objects_policies.sql` | Present | Matched |
| `20260601111400` | `20260601111400_013_update_storage_insert_policy.sql` | Present | Matched |
| `20260718000000` | Not found in available repositories, refs, artifacts, traces, or backups | Present | Unknown source and effects; unresolved remote-only version blocks deployment |
| `20260806000100` | `20260806000100_harden_payment_verification.sql` | Present | Matched |
| `20260806000200` | `20260806000200_enable_order_payment_realtime.sql` | Present | Matched |
| `20260806000300` | `20260806000300_admin_fulfillment_workflow.sql` | Missing | Local-only; three columns exist, but the migration's RPC is absent and live payment verification differs |
| `20260906202400` | `20260906202400_create_notification_preferences.sql` | Missing | Local-only; the live table's columns and keys match; extra RLS policies and broad grants are not in this SQL source |
| `20261106000100` | `20261106000100_create_notification_center.sql` | Missing | Local-only by ledger; must not be deployed during reconciliation |

The complete-ledger query returned all 16 rows, each reporting a total of 16. The unknown `20260718000000` row is unresolved and blocks `supabase:push`; do not mark it reverted without authoritative evidence.

The migration ledger proves a version is recorded, not whether SQL was executed by `db push`, `migration repair`, or another process. A missing ledger entry also cannot prove that the SQL was never run manually. Therefore no row's execution provenance or live schema effect is inferred here.

### Git evidence

- `20260531_003_storage_buckets.sql` is empty and has an eight-digit prefix. It is separate from the actual `20260531052521_003_storage_buckets.sql`; preserve both as historical evidence.
- `20260531052522_004_profile_rls_policies.sql` was present in the initial `eb2f1e1` commit (2026-06-30) and deleted in `87ee522` (2026-08-06). It has now been restored byte-for-byte from `eb2f1e1` as source recovery only; it was not executed.
- `20260531052520_002_production_schema_refinements.sql` differs from its initial `eb2f1e1` version by one `orders.order_status` check-constraint value: `refunded` was added in `87ee522` (2026-08-06). The remote ledger records version `20260531052520`, but does not reveal which file contents were applied. Compare the live constraint before deciding on a forward migration.
- `20260718000000` is in the complete remote ledger but no corresponding file or commit was found in the current repository, available sibling Git repositories, or local migration artifacts. The available Supabase CLI trace records successful `migration list` command metadata only; it contains no migration SQL or deployment provenance. The local schema backup is empty. Supabase project-level deployment logs were not available through the read-only CLI/session in this environment. Do not fabricate its contents or mark it reverted; this unresolved version blocks deployment.

### Phase 2 read-only schema comparison (2026-11-06)

#### `20260906202400_create_notification_preferences.sql`

The migration source creates only `public.notification_preferences` with seven columns, a primary key, and a foreign key. The live table matches those definitions:

| Column | Type | Nullable | Default |
|---|---|---:|---|
| `user_id` | `uuid` | no | none |
| `order_updates` | `boolean` | no | `true` |
| `promotions` | `boolean` | no | `true` |
| `wishlist_alerts` | `boolean` | no | `true` |
| `new_arrivals` | `boolean` | no | `false` |
| `created_at` | `timestamptz` | no | `now()` |
| `updated_at` | `timestamptz` | no | `now()` |

The live table has exactly the source primary key (`user_id`) and foreign key (`user_id REFERENCES auth.users(id) ON DELETE CASCADE`), no additional constraints, and one index: the primary-key unique btree index. RLS is enabled but not forced. Three additional live policies, all absent from the migration SQL, allow authenticated users to select, insert, and update only their own preference row. There are no triggers or related public functions, so `updated_at` is not automatically changed by a trigger.

The migration contains no `GRANT` statements. The live table ACL grants `DELETE`, `INSERT`, `REFERENCES`, `SELECT`, `TRIGGER`, `TRUNCATE`, and `UPDATE` to `anon`, `authenticated`, `postgres`, and `service_role`. These grants cannot be attributed to this migration; the `anon` role has no matching table policy, while the authenticated policies scope access to `auth.uid() = user_id`. The table definition matches exactly, but the extra RLS policies and ACL provenance require review. The schema evidence supports considering a ledger-only applied reconciliation after human approval; it does not prove how the table was created.

#### `20260806000300_admin_fulfillment_workflow.sql`

All three nullable timestamp columns (`processing_at`, `shipped_at`, `delivered_at`) exist on `public.orders` with no defaults, matching the migration's `ADD COLUMN IF NOT EXISTS` definitions. Their provenance is unknown.

The migration's `public.advance_order_fulfillment(uuid,text,text)` function is absent. Its intended admin-only transitions (paid `confirmed` to `processing`, `processing` to `shipped` with required tracking, and `shipped` to `delivered`) and timestamp updates are therefore not implemented by that RPC. The live `public.verify_payment_proof(uuid)` is admin-only and security-definer, locks the proof and order, rejects cancelled orders, accepts only submitted proofs, and marks the proof verified. It then sets the order to `paid`/`confirmed`; unlike the migration's replacement definition, it does not set `processing_at` or move the order directly to `processing`. The live `orders_order_status_check` allows all relevant statuses.

`public.start_order_processing(uuid)` is also absent from the live catalog, although [orderFulfillmentService.ts](../services/orderFulfillmentService.ts) calls that RPC. Shipping and delivery in that service are direct `orders` updates rather than calls to a transition-validating RPC. Do not apply migration `20260806000300` as a shortcut: it would replace payment-verification behavior and introduce an RPC the current service does not call. After the intended status flow is approved, implement it with a new forward-only migration aligned to the application, preserving the existing live `verify_payment_proof` semantics unless a separately reviewed behavior change is approved. Keep notification-table/function deployment separate.

#### Unknown migration `20260718000000`

Searches covered current and sibling local repositories, their available refs, local Copilot/Codex session artifacts, repository migration and backup files, and the available Supabase CLI trace. No source or deployment record was found. The CLI trace only proves that `migration list` ran successfully; it does not contain SQL or actor provenance. The local `remote-public-schema-backup.sql` is empty. Supabase project-level logs were not available through the read-only access used here. Classification remains **unknown / insufficient evidence**. This row must remain unresolved and blocks deployment; no revert is proposed.

### Proposed reconciliation (not executed)

1. `20260531`: after confirming with the migration owner that the empty file is its complete source and no SQL was run under the version, propose marking it **reverted**. It is an invalid no-op, but the ledger alone cannot prove execution provenance. Do not delete or rename the historical file.
2. `20260531052522`: source recovery is complete and byte-identical to original Git. Keep its remote row **applied**; the later profile-policy migrations supersede its present effects. Do not re-execute it or rewrite its history.
3. `20260906202400`: after human review of the exact table definition, constraints, extra policies, and broad ACL, propose marking it **applied** without executing SQL. Risk: a ledger-only decision does not change or validate live permissions.
4. `20260718000000`: no repair. Keep it unresolved and blocking deployment until authoritative source/provenance is recovered. Do not mark reverted based on absence of a local file.
5. `20260806000300`: leave unresolved/local-only. The columns exist but the intended RPC is absent and payment-verification behavior differs. Approve the desired order flow, then use a new forward-only migration; do not mark this migration applied to skip missing effects.
6. Keep `20261106000100` pending and do not deploy Notification Center during this reconciliation.
7. Preserve `20260531052520` as historical evidence. Its live `refunded` status constraint exists, but the remote ledger cannot establish which file revision ran.

## Creating migrations

```powershell
npx --yes supabase@2.117.0 migration new descriptive_change
```

Commit every generated file. Use a unique valid 14-digit UTC timestamp and non-empty SQL. Never rewrite, rename, delete, or backdate a migration that may have reached a shared database; use a forward-only migration instead.

## Catalog notification outbox (prepared, not applied)

The catalog notification implementation is ordered as follows:

1. `20261118103000_catalog_notification_events.sql` adds the publication markers and catalog event triggers. It depends on the existing `products`, `promotions`, `wishlist`, `profiles`, and `notifications` tables and their referenced columns.
2. `20261118113000_catalog_notification_outbox.sql` creates durable push claims and the catalog outbox, claim/retry functions, and scheduled-promotion publisher. It depends on `notifications.event_key` being unique and the notification center schema from `20261106000100_create_notification_center.sql`; it installs `pg_net` if that extension is available to the migration role.
3. `20261118123000_catalog_outbox_fencing.sql` adds claim tokens and replaces the initial outbox RPC signatures so stale workers cannot complete or retry a newer claim.

The files use additive DDL and replace only their specifically named functions and triggers. The production schema export was unavailable during preparation, so before applying them verify that the existing production columns, types, notification event-key uniqueness, trigger definitions, and grants match the assumptions in the SQL. `IF NOT EXISTS` does not validate the definition of an existing same-named object. Do not reconcile or rewrite the historical `20260718000000` migration as part of this feature.

No cron job or Vault secret is created by these migrations. Before enabling the scheduler, separately verify production availability and authorization for `pg_cron`, `pg_net`, and Supabase Vault; choose a production-specific schedule/job name; and configure Vault entries named `catalog_notification_worker_url` and `catalog_notification_worker_secret` plus the Edge Function secret `CATALOG_NOTIFICATION_WORKER_SECRET`. The secret values and production URL must be provisioned outside source control. The `process-catalog-notification-outbox` function is not JWT-authenticated and rejects requests without the matching `x-catalog-worker-secret`; protect and rotate that secret through the deployment process.

The merged `send-push-notification` source preserves the deployed v14 direct request contract and adds catalog dispatch separately. Deploying either Edge Function and applying migrations are production operations and are not performed by this repository workflow.
