# Phase 4.5 — Provenance Investigation: `20260718000000`

**Investigation date:** 2026-11-06\
**Project:** `vgqlqzjpwnckwvpubrvb`\
**Supabase CLI:** `2.117.0`\
**Final classification:** **PARTIALLY RECOVERED**

## 1. Executive summary

The original SQL is now recoverable from two independent source records:

1. The remote `supabase_migrations.schema_migrations` row for version
   `20260718000000` contains the migration name and four SQL statements.
2. VS Code Local History records two snapshots for the exact corresponding
   migration path. Its later snapshot matches the four SQL statements in the
   remote row.

The current live catalog contains all three expected schema effects:
`orders.payment_reference` (nullable `text`), the `orders_order_status_check`
constraint allowing `refunded`, and `idx_orders_order_status`.

This is strong evidence for the source SQL and for matching current effects, but
it does **not** close the execution chain. In Supabase CLI `2.117.0`,
`migration repair --status applied` can store a local migration's name and SQL
statements in the ledger without executing those statements. No dashboard
audit/deployment event, actor, execution timestamp, or CLI “migration applied”
trace was accessible. The matching live effects could result from migration
execution, manual SQL, or other changes; schema state alone cannot establish
which.

**The migration remains a production deployment blocker** pending formal review
of the recovered SQL, ledger row, live state, and execution/reconciliation
history. Do not replay it or alter migration history as part of this
investigation.

## 2. Existing evidence reviewed

| Source | Location / inspection | Findings | Strength and limitations |
|---|---|---|---|
| Previous migration audit and Phase 2 comparison | [SUPABASE_MIGRATIONS.md](../docs/SUPABASE_MIGRATIONS.md), especially “Existing historical discrepancies,” “Git evidence,” and “Unknown migration” | The 2026-11-06 audit recorded the version as remote-only; said no source had been found; the captured CLI trace was only a migration-list check; the local schema backup was empty; and project-level deployment logs were unavailable. | High-confidence record of the earlier investigation, but its source search did not find the VS Code Local History entry or inspect the ledger `statements` column. |
| Earlier migration investigation checkpoints | `C:\Users\chadv\.copilot\session-state\df897b6f-7ab4-48ab-a085-8ce56e1c8c17\checkpoints\001-reconciling-supabase-migration.md` and `...\checkpoints\002-tracing-order-fulfillment-life.md` | Reaffirm the ledger/source distinction and that the migration had no source in the repository history inspected then. | Historical summaries; not execution records. |
| Phase 4.4 Final Remediation Design | Searched repository and accessible local session-state material for “Phase 4.4” and “Final Remediation Design.” | No separate Phase 4.4 design artifact was located in the accessible sources. | Not available for review; no contents inferred. |
| Repository state | Local `main`, `remotes/origin/main`; `git ls-remote --heads --tags origin`; `git log --all --full-history` for the exact migration path | Only `main` was listed from `origin`; no local commit was found for the exact migration path. Current local migration directory lacks the file. | High confidence for the refs and reachable local history accessible at investigation time; does not cover inaccessible forks or private copies. |
| Local schema backup | `supabase/remote-public-schema-backup.sql` | File length is zero bytes. | Direct evidence that this backup cannot establish the migration’s contents/effects. |
| Current application and migration source | Targeted searches for the migration version, `payment_reference`, and `idx_orders_order_status` in repository SQL and application sources | No local migration SQL defines `payment_reference` or `idx_orders_order_status`; application types, mapper, and order detail UI use `payment_reference`. The local base schema source includes a `refunded` order status, so that constraint value is not unique evidence of this migration. | Useful context, not execution provenance. |

## 3. New sources investigated

### A. Remote Supabase migration metadata

Using `npx --yes supabase@2.117.0 db query --linked --output json`, read-only
queries established:

- The row for version `20260718000000` exists in
  `supabase_migrations.schema_migrations`.
- The row’s `name` is `add_payment_reference_and_fix_order_status`.
- It contains four stored SQL statements.
- The ledger table has `version text NOT NULL`, nullable `statements` (array),
  and nullable `name text`.
- The row query returned only migration metadata; no customer tables or
  customer records were queried.

The row is direct evidence of registration and a recoverable SQL source. The
ledger schema has no execution timestamp or actor field in the columns
inspected.

### B. Live schema/catalog metadata

Read-only queries inspected only `information_schema` and PostgreSQL catalog
metadata for `public.orders`:

- `payment_reference`: `text`, nullable, no default.
- `orders_order_status_check`: permits `pending`, `confirmed`, `processing`,
  `shipped`, `delivered`, `cancelled`, and `refunded`.
- `idx_orders_order_status`: btree index on `order_status`.

These are consistent with the recovered SQL. The constraint’s `refunded` value
also appears in the current repository’s base schema source, so that effect
cannot be uniquely attributed to this migration. The column and index have no
other local migration source found in this investigation. Even matching
catalog state does not establish who executed the SQL or when.

### C. VS Code Local History

`C:\Users\chadv\AppData\Roaming\Code\User\History\-2614b122\entries.json`
associates the history entries with the exact resource path:

`supabase/migrations/20260718000000_add_payment_reference_and_fix_order_status.sql`

It records two “Chat Edit” snapshots:

| Snapshot | Recorded UTC time | Content |
|---|---|---|
| `T0N2.sql` | 2026-07-18 13:38:03.686 UTC | Initial SQL: add `payment_reference`; drop and recreate the order-status check. |
| `9fLz.sql` | 2026-07-18 13:50:58.445 UTC | Revised SQL: idempotent column/index creation, guarded constraint drop, and the same recreated check. This matches the four SQL statements stored in the remote ledger. |

This is strong local source-provenance evidence because the Local History
metadata binds both snapshots to the versioned migration path. It does not show
which snapshot was used for execution, whether either was run, or whether the
ledger was repaired later. The version’s timestamp alone is not an execution
timestamp.

### D. Supabase CLI `2.117.0` behavior

The CLI release tag was verified read-only from the Supabase CLI repository.
Its `migration up` documentation describes migrations as applied
transactionally. Its `migration repair` documentation says `--status applied`
upserts the version’s name and statements from the matching local migration
file; this operation repairs history rather than executing the SQL.

- [`migration up` behavior at the `v2.117.0` source tag](https://github.com/supabase/cli/blob/21db855916f2c2b12f61cde923a27094b8528b23/apps/cli/src/commands/migration/up/SIDE_EFFECTS.md)
- [`migration repair` behavior at the `v2.117.0` source tag](https://github.com/supabase/cli/blob/21db855916f2c2b12f61cde923a27094b8528b23/apps/cli/src/commands/migration/repair/SIDE_EFFECTS.md)

This establishes that a nonempty `statements` field is compatible with either
normal migration application **or** a repair performed while a matching local
file existed. It does not identify which route was used on this project.

### E. GitHub and CI/CD

Inspected the accessible `chad-vitto/jewelry-e-commerce` repository:

- GitHub code search for `20260718000000` and for the recovered SQL phrase
  returned no matching repository files.
- The remote `supabase/migrations` directory does not contain this migration.
- GitHub’s commit search for the exact migration path and for 2026-07-17 through
  2026-07-20 returned no commits.
- The accessible pull-request listing returned no entries.
- GitHub Actions reported zero visible workflows and zero visible workflow
  runs.
- No local `.github` workflow files were found.

This provides no GitHub source, PR, workflow, or deployment artifact. It does
not cover an inaccessible repository, external CI provider, deleted artifact
retention, or a private developer copy.

### F. Developer environment and conversation artifacts

- PowerShell command history search for the exact migration version produced
  no match.
- Exact migration filename search in the accessible local Recycle Bin found no
  item.
- The local OneDrive tree exists, but an exact version-prefix file search found
  no copy. OneDrive cloud version history was not accessible.
- Search of accessible Copilot session artifacts found investigation notes
  and the current request, but no earlier SQL Editor result or deployment
  receipt. No Phase 4.4 design file was located.
- Search of local VS Code SQLTools logs for the migration version found no
  matching log.

These are bounded local searches, not proof that no remote version history,
unindexed backup, or external conversation artifact exists.

### G. Supabase Dashboard, logs, and backup/PITR records

No Supabase Dashboard history, project audit-log, deployment-event, SQL Editor
history, or backup/PITR metadata interface was available in this environment.
The prior audit also records project-level logs as unavailable. No claim is
made that those sources were checked. No credentials or environment-variable
values were inspected or disclosed.

## 4. Recovered original SQL

The exact version row stores the following four statements (shown in execution
order; semicolons below are separators for readability):

```sql
-- Add payment_reference column to orders table (if it doesn't exist)
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS payment_reference text;

-- Update order_status CHECK constraint to include 'refunded'
-- First, we need to drop the old constraint and add a new one
ALTER TABLE orders
DROP CONSTRAINT IF EXISTS orders_order_status_check;

ALTER TABLE orders
ADD CONSTRAINT orders_order_status_check CHECK (order_status IN ('pending','confirmed','processing','shipped','delivered','cancelled','refunded'));

-- Create index if not exists for better query performance
CREATE INDEX IF NOT EXISTS idx_orders_order_status ON orders(order_status);
```

The latest Local History snapshot at
[`9fLz.sql`](<C:/Users/chadv/AppData/Roaming/Code/User/History/-2614b122/9fLz.sql>)
matches the stored statements. The earlier snapshot
[`T0N2.sql`](<C:/Users/chadv/AppData/Roaming/Code/User/History/-2614b122/T0N2.sql>)
is an earlier variant and is not the text held in the remote row.

The recovered source is authentic as SQL associated with this migration
version. It is not, by itself, proof that these statements were executed.

## 5. Evidence chain matrix

| Evidence question | Finding | Confidence |
|---|---|---:|
| **Registration:** Is version `20260718000000` recorded remotely? | Yes. A read-only query returned the matching version row. | 10/10 |
| **Source:** Is SQL recoverable and associated with this version? | Yes. The remote row has a migration name and four statements; the latest Local History snapshot is bound to the exact versioned path and matches those statements. | 10/10 |
| **Execution:** Does the evidence prove the SQL ran? | No. Normal CLI migration application records the statements, but CLI `migration repair --status applied` can record name/statements without applying them. No actor, execution timestamp, successful apply log, or Dashboard execution event was available. | 9/10 that exact execution provenance is unproven |
| **Effects:** Are expected schema effects present now? | Yes. The nullable text column, expected order-status constraint, and index are present. | 10/10 for current catalog state |
| **Attribution:** Are current effects uniquely attributable to this migration? | No. The constraint value is present in another local schema source; column/index state can also result from manual SQL or other actors. No before/after snapshot or execution record links effects to this migration. | 9/10 that attribution is incomplete |

The user-reported possibility of manually run Dashboard SQL is consistent with
the evidence, but no Dashboard event or SQL Editor record was obtained to
confirm it.

## 6. Confidence assessment

- **Recovered SQL content:** Very high. The remote ledger row and matching
  versioned Local History snapshot independently agree.
- **Registration:** Very high. The remote metadata query directly returned the
  version row.
- **Current catalog effects:** Very high. Read-only catalog queries returned
  all expected artifacts.
- **Actual execution and execution method:** Unresolved. Ledger repair can
  populate the same statement metadata without execution; no execution record
  was accessible.
- **Attribution of effects:** Moderate. Current catalog state matches the
  recovered SQL, but no pre-migration snapshot or audit event establishes
  causality.
- **Actor and exact execution time:** Unknown.

## 7. Remaining unknowns and inaccessible evidence

1. Whether SQL was applied by `db push` / `migration up`, run manually in the
   SQL Editor, or merely recorded via `migration repair`.
2. Which actor initiated any execution or repair, and its exact time.
3. Whether a Dashboard SQL history or project audit entry survives for
   2026-07-18 and nearby dates.
4. Whether PITR/backup snapshots before and after execution can show when the
   catalog effects appeared.
5. Whether external CI, private forks, another developer machine, or
   cloud-sync version history retains an execution artifact.
6. Whether the first local snapshot was ever used; only the later snapshot
   matches the remote row’s statements.
7. Whether any subsequent manual change altered or re-created these same
   catalog objects.

## 8. Evidence-backed recovery options

1. Preserve the remote row output and both Local History snapshots as
   investigation evidence. Do not rewrite the historical row.
2. Ask a project owner with Dashboard access to review only relevant
   migration/deployment logs, SQL Editor history, and audit events around
   2026-07-18. Capture actor, timestamp, target, and whether the event was
   execution or history repair. Do not expose customer records.
3. Ask the owner to check available backup/PITR metadata and, if justified,
   compare schema catalogs from an isolated restore immediately before and
   after the possible operation. Do not restore over or modify production.
4. Check external CI/provider artifacts and other authorized developer
   machines for apply logs or an original file/hash. Treat such records as
   corroboration, not as proof unless bound to this project and version.
5. Have a database owner formally compare the recovered SQL and current
   catalog against the deployment blocker. Until approved, do not run the SQL,
   repair migration history, or push pending migrations.
6. If future work needs behavior beyond the recovered and verified current
   state, create a separately reviewed, forward-only migration with new intent
   and a new version. Do not represent replacement SQL as the historical
   migration.

## 9. Recommended next action

Request an owner-authorized read-only review of the Supabase Dashboard’s
migration/deployment history, SQL Editor history, and audit logs, specifically
to distinguish migration application from `migration repair` or manual SQL.
Then formally review the recovered source and current catalog state together.
Maintain the deployment block until that review determines a safe,
documented reconciliation path. Do not “clean” migration history to obtain a
green status.

## 10. Explicit production deployment status

**BLOCKED.** The source SQL and present schema effects are recovered, but the
execution method and provenance chain remain incomplete. No deployment,
migration repair, migration push, database write, or schema change was
performed.

## 11. Final decision

**PARTIALLY RECOVERED** — authentic source SQL, remote registration, and
matching live effects are established; the execution chain and causal
attribution remain incomplete.

## 12. Safety confirmation

- No application code changed.
- No migration files were created, restored, or modified.
- No database writes or schema changes were made.
- No migration repair or push was run.
- No deployment was performed.
- No customer personal data was accessed.
- Existing unrelated worktree modifications were preserved.
