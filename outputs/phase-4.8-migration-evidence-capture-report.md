# Phase 4.8 — Migration Evidence Capture & Audit Report

**Capture date:** 2026-11-06 (UTC)\
**Project reference:** `vgqlqzjpwnckwvpubrvb`\
**CLI:** Supabase `2.117.0`; Node `v22.21.0`; npm `11.13.0`\
**Scope:** Read-only evidence capture for the migration discrepancy inventory and the unresolved migration `20260718000000_add_payment_reference_and_fix_order_status.sql`.

## 1. Executive conclusion

**RECONCILIATION CONDITIONALLY READY; production `db push` and deployment remain NO-GO.** Leave remote version `20260718000000` untouched. Do not mark it applied or reverted, and do not replay its SQL. The remote version row and four stored statements are confirmed; an exact-path VS Code Local History snapshot independently matches the stored SQL; and the live `orders` catalog contains the expected final column, constraint, and index. These observations establish SQL/source authenticity and current schema state, not actual execution or causal attribution. [EVID-002, EVID-003, EVID-004, EVID-005, EVID-007, EVID-009, EVID-014]

The fresh version comparison reports 18 local migration files and 16 remote versions: 15 version matches (including one invalid/empty local file), one remote-only version (`20260718000000`), and three local-only versions (`20260806000300`, `20260906202400`, `20261106000100`). Local validation additionally fails because `20260531_003_storage_buckets.sql` is empty and has an invalid 8-digit version. The current workflow blocks remote-only, invalid, and local-validation discrepancies; its tests passed 14/14. [EVID-002, EVID-003, EVID-006, EVID-011, EVID-012]

Execution provenance remains **D — unverified**. No authoritative execution receipt, actor, timestamp, or causal link was available. Dashboard/audit/SQL Editor/backup sources were not exposed for this phase; prior Phase 4.5 notes say they were inaccessible then. Unavailable is not the same as searched and not found. The user-reported possibility of manual Dashboard SQL is not confirmed evidence. [EVID-013, EVID-016]

## 2. Evidence quality and evidence register

Quality grades are assigned per captured item:

- **A — Authoritative:** direct artifact, catalog, ledger, source-file, or test observation for the fact it measures.
- **B — Strong corroboration:** independent source records agree, but a critical attribution is missing.
- **C — Circumstantial:** indirect evidence or a limited inference.
- **D — Unverified:** unsupported, inaccessible, or unresolved.

An A-grade ledger or catalog artifact is not A-grade execution proof. Evidence IDs below map to the files listed in [the evidence register](./phase-4.8-evidence/evidence-register.md). The same register is included in this report for auditability.

| ID | Artifact path | Capture (UTC) | Type / quality | Finding supported; confidence | Limitations |
|---|---|---|---|---|---|
| EVID-001 | `phase-4.8-evidence/execution-history/EVID-001_capture-time.txt` | 2026-11-06 14:47:46.327Z | Sanitized worktree snapshot / A | Before capture: 24 tracked paths modified, 11 untracked; target file absent. High confidence for the status summary at capture. | Counts only; unrelated paths/content intentionally omitted. |
| EVID-002 | `phase-4.8-evidence/remote-ledger/EVID-002_migration-list.json` | 2026-11-06 14:52:27.141Z | Pinned CLI migration-list response / A | Local/remote version pairing; target is remote-only; three local-only versions; CLI exit 0. High confidence for the list response. | Migration list is a version comparison, not execution evidence. |
| EVID-003 | `phase-4.8-evidence/remote-ledger/EVID-003_complete-ledger-version-snapshot.json` | 2026-11-06 14:52:35.013Z | Read-only complete-ledger query / A | 16 remote rows, each reports total 16; target registered. High confidence for the returned ledger snapshot. | Metadata only; a snapshot, not an execution receipt. |
| EVID-004 | `phase-4.8-evidence/remote-ledger/EVID-004_target-migration-ledger-row.json` | 2026-11-06 14:52:43.779Z | Read-only target-ledger query / A | Exact version/name and four stored SQL statements. High confidence for stored row contents. | Ledger registration and statements do not prove execution. |
| EVID-005 | `phase-4.8-evidence/schema-catalog/EVID-005_orders-target-catalog.json` | 2026-11-06 14:55:09.498Z | Read-only catalog query / A | Current column, constraint, table, and status-index definitions/metadata. High confidence for the queried catalog state. | No historical snapshot, causal attribution, or unrelated schema inventory. |
| EVID-006 | `phase-4.8-evidence/local-migrations/EVID-006_local-migration-inventory.json` | 2026-11-06 14:55:48.160Z | Local files, hashes, Git status / A | 18 migration files with exact paths, sizes, SHA-256, tracked status, version, emptiness, and filename-shape validation. High confidence for the capture. | Current worktree inventory only; does not establish what ran remotely. |
| EVID-007 | `phase-4.8-evidence/git-history/EVID-007_local-history-final-sql-inert.txt` | 2026-11-06 14:57:36.111Z; source snapshot 2026-07-18 13:50:58.445Z | Exact inert Local History copy / A | Revised SQL snapshot associated with the versioned migration path. High confidence in copied snapshot bytes. | Not a database execution receipt. |
| EVID-008 | `phase-4.8-evidence/git-history/EVID-008_local-history-earlier-sql-inert.txt` | 2026-11-06 14:57:36.111Z; source snapshot 2026-07-18 13:38:03.686Z | Exact inert Local History copy / A | Earlier variant associated with the versioned path. High confidence in copied snapshot bytes. | Earlier variant differs from the ledger version and does not prove execution. |
| EVID-009 | `phase-4.8-evidence/git-history/EVID-009_local-history-provenance-sanitized.json` | 2026-11-06 14:57:36.111Z | Sanitized Local History metadata extract / A | Exact resource URI, snapshot identifiers, categories, and UTC timestamps. High confidence for extracted metadata. | Unrelated editor prompt text omitted; metadata cannot identify which snapshot was executed. |
| EVID-010 | `phase-4.8-evidence/git-history/EVID-010_git-provenance.json` | 2026-11-06 14:58:02.838Z | Git refs/object/hash inspection / A | No reachable Git history for target file; restored profile migration matches original Git blob; base migration differs between recorded commits. High confidence for inspected local Git objects. | Reachable local repository evidence only; not execution evidence. |
| EVID-011 | `phase-4.8-evidence/workflow-tests/EVID-011_workflow-test-run.json` | 2026-11-06 14:58:02.810Z | Test-run output / A | `npm run test:supabase-workflow`: 14 passed, 0 failed, exit 0; CLI pin and runtime versions recorded. High confidence for this test run. | Tests mock CLI responses; they do not prove production behavior beyond tested code paths. |
| EVID-012 | `phase-4.8-evidence/workflow-tests/EVID-012_workflow-gate-source-hashes.json` | 2026-11-06 14:58:51.729Z | Workflow source hash/status review / A | Hashes and current Git status for workflow implementation, test, and package scripts; fail-closed gate behavior reviewed. High confidence for these current file snapshots. | Behavior summary is code review, not a live push test. Workflow files are untracked in this worktree and `package.json` is modified. |
| EVID-013 | `phase-4.8-evidence/execution-history/EVID-013_execution-evidence-availability.json` | 2026-11-06 14:58:51.814Z | Availability/limitation record / D | Identifies unavailable or not re-investigated execution sources; preserves the user-reported Dashboard possibility as unconfirmed. High confidence that these sources were not available through this investigation's tools; no conclusion of non-execution. | Prior investigation findings are not a fresh audit-log search. |
| EVID-014 | `phase-4.8-evidence/git-history/EVID-014_source-content-and-commit-time-comparison.json` | 2026-11-06 14:59:10.441Z | Derived content and Git timestamp comparison / B | Normalized Local History snapshot matches the four ledger statements; records source commit timestamps for historical comparison. High confidence in comparison result. | Source agreement establishes provenance of SQL text, not its execution. |
| EVID-015 | `phase-4.8-evidence/execution-history/EVID-015_final-worktree-integrity.txt` | 2026-11-06 15:04:21.816Z | Final worktree/source-integrity snapshot / A | Post-capture status summary and comparison of local migration/workflow hashes against EVID-006/EVID-012. High confidence for the check performed. | Counts omit unrelated paths; pre-existing modifications remain. |
| EVID-016 | `phase-4.8-evidence/execution-history/EVID-016_prior-phase-report-provenance.json` | 2026-11-06 15:00:29.392Z | Prior-report hashes and bounded findings / B | Hashes Phase 4.5, Phase 4.7, and migration workflow documentation; records prior claims used for context. High confidence the referenced files match these hashes. | Prior schema claims are not refreshed except where EVID-005 covers the target objects. |
| EVID-017 | `phase-4.8-evidence/remote-ledger/EVID-017_linked-project-reference.json` | 2026-11-06 15:02:41.743Z | Local linked-project reference / A | Project ref `vgqlqzjpwnckwvpubrvb` used for `--linked` queries. High confidence for local link metadata. | The `config.toml` project slug is not a remote project ref; no credentials were read. |

## 3. Remote ledger and recovered source

The `--linked` migration-list response and complete version query both exited
successfully. The local linked-project reference is
`vgqlqzjpwnckwvpubrvb`. The complete-ledger result returned 16 rows and every
row reported total 16. Version `20260718000000` is registered remotely as
`add_payment_reference_and_fix_order_status` and stores four statements.
[EVID-002, EVID-003, EVID-017]

The remote statement array is preserved in EVID-004. The later VS Code Local
History snapshot is copied byte-for-byte as an inert `.txt` evidence file in
EVID-007, and its sanitized resource metadata is in EVID-009. After
line-ending/whitespace normalization, the snapshot matches all four stored
statements. The earlier snapshot EVID-008 is a different, earlier variant.
This is **B — strong corroboration** that the SQL was associated with this
versioned file, not proof either version was executed. [EVID-004, EVID-007,
EVID-008, EVID-009, EVID-014]

The exact migration file is absent from the local migration directory and no
reachable Git commit for that path was returned. Local History is the recovered
source provenance; it is not a current migration file and is not restored as
one. [EVID-006, EVID-009, EVID-010]

### Evidence chain (keep the questions distinct)

| Question | Finding | Quality / confidence |
|---|---|---|
| Authenticity of recovered SQL | Remote ledger statements match the later Local History snapshot associated with the exact versioned path. | **B — strong corroboration**, high confidence in text association. [EVID-004, EVID-007, EVID-009, EVID-014] |
| Remote registration | Version, name, and four statements are present in the remote ledger snapshot. | **A — authoritative** for registration. [EVID-003, EVID-004] |
| Actual SQL execution | No authoritative apply event, actor, or execution timestamp was available. CLI history repair can populate ledger metadata without executing SQL, as described in the prior provenance report. | **D — unverified**; execution remains unknown. [EVID-013, EVID-016] |
| Current schema effects | The column, status constraint, and named status index match the recovered SQL's final definitions. | **A — authoritative** for current queried definitions. [EVID-005] |
| Causal attribution | Current state cannot identify which action created it. The base migration source also includes `refunded` and a second status index exists. | **D — unverified**. [EVID-005, EVID-010, EVID-014, EVID-016] |

## 4. Current relevant schema baseline

The catalog query was restricted to `public.orders`, the target column,
constraint, indexes on `order_status`, and ownership/RLS metadata. It returned
no application rows or personal information. [EVID-005]

| Object | Exact current definition / metadata |
|---|---|
| `public.orders` | Owner `postgres`; RLS enabled; not forced. |
| `payment_reference` | `text`; nullable; default `NULL`; generated attribute empty; identity attribute empty. |
| `orders_order_status_check` | `CHECK (order_status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'processing'::text, 'shipped'::text, 'delivered'::text, 'cancelled'::text, 'refunded'::text]))`; validated; not deferrable; not initially deferred. |
| `idx_orders_order_status` | `CREATE INDEX idx_orders_order_status ON public.orders USING btree (order_status)`; owner `postgres`; non-unique; valid; ready; not primary. |
| `idx_orders_status` | `CREATE INDEX idx_orders_status ON public.orders USING btree (order_status)`; owner `postgres`; non-unique; valid; ready; not primary. |

Both named btree indexes are present on the same column. The base migration
source already has `idx_orders_status`, and a Git diff records that `refunded`
was added to its check constraint in a later commit. These facts weaken causal
attribution and mean future work must inspect definitions and query usage
before adding/dropping either index. They do not prove which historical SQL
ran. [EVID-005, EVID-010, EVID-014]

## 5. Migration discrepancy inventory

Status is taken from the fresh CLI version list, complete remote version
snapshot, and current local file inventory. “Matched” means version matched,
not SQL content or execution. Execution confidence for every row remains
**D — unknown** absent authoritative execution evidence. Schema-effect
confidence is limited to the exact objects queried in EVID-005; prior report
observations are explicitly labeled as prior, not rechecked. The local file
path, size, hash, tracking status, and filename validation are in EVID-006.
[EVID-002, EVID-003, EVID-006, EVID-013]

| Version | Local file/status | Remote | Source authenticity classification | Execution confidence | Schema-effect confidence | Replay safety / treatment | Evidence |
|---|---|---|---|---|---|---|---|
| `20260531` | `supabase/migrations/20260531_003_storage_buckets.sql`; tracked, 0 bytes, invalid timestamp and empty | Present | **A** current local file is empty; original executed SQL **D** unknown | **D** | Not assessed | Do not repair/replay; preserve and obtain owner evidence before separate history decision. | EVID-002, EVID-003, EVID-006, EVID-013 |
| `20260531052520` | `supabase/migrations/20260531052520_002_production_schema_refinements.sql`; tracked | Present | Current source exists; historical Git source changed between `eb2f1e1` and `87ee522`; exact applied contents unknown | **D** | Current order-status check and `idx_orders_status` observed, attribution unknown | Do not replay; preserve historical source and review any new changes forward-only. | EVID-005, EVID-006, EVID-010, EVID-014 |
| `20260531052521` | `supabase/migrations/20260531052521_003_storage_buckets.sql`; tracked | Present | Current source present; historical applied-content comparison not captured here | **D** | Not assessed | Do not infer applied effects from version match; no automatic replay or history edit. | EVID-002, EVID-003, EVID-006, EVID-013 |
| `20260531052522` | `supabase/migrations/20260531052522_004_profile_rls_policies.sql`; untracked recovered file, 1,321 bytes | Present | **A** current file byte-identical to blob at `eb2f1e1`; recovered source, not a new execution | **D** | Not assessed in this phase | Preserve recovered source; do not execute/replay or treat restored file as execution proof. | EVID-006, EVID-010, EVID-013, EVID-016 |
| `20260531052523` | `supabase/migrations/20260531052523_005_fix_profile_rls_policies.sql`; tracked | Present | Current source present; remote statement text not compared in this phase | **D** | Not assessed | Preserve; no replay or history change absent reviewed schema evidence. | EVID-002, EVID-003, EVID-006, EVID-013 |
| `20260531052524` | `supabase/migrations/20260531052524_006_relax_profile_insert_policy.sql`; tracked | Present | Current source present; remote statement text not compared in this phase | **D** | Not assessed | Preserve; no replay or history change absent reviewed schema evidence. | EVID-002, EVID-003, EVID-006, EVID-013 |
| `20260531052525` | `supabase/migrations/20260531052525_007_simplify_profile_policies.sql`; tracked | Present | Current source present; remote statement text not compared in this phase | **D** | Not assessed | Preserve; no replay or history change absent reviewed schema evidence. | EVID-002, EVID-003, EVID-006, EVID-013 |
| `20260531052526` | `supabase/migrations/20260531052526_008_admin_profile_policies.sql`; tracked | Present | Current source present; remote statement text not compared in this phase | **D** | Not assessed | Preserve; no replay or history change absent reviewed schema evidence. | EVID-002, EVID-003, EVID-006, EVID-013 |
| `20260531052527` | `supabase/migrations/20260531052527_009_fix_profile_recursion.sql`; tracked | Present | Current source present; remote statement text not compared in this phase | **D** | Not assessed | Preserve; no replay or history change absent reviewed schema evidence. | EVID-002, EVID-003, EVID-006, EVID-013 |
| `20260531052528` | `supabase/migrations/20260531052528_010_fix_storage_policies.sql`; tracked | Present | Current source present; remote statement text not compared in this phase | **D** | Not assessed | Preserve; no replay or history change absent reviewed schema evidence. | EVID-002, EVID-003, EVID-006, EVID-013 |
| `20260601105000` | `supabase/migrations/20260601105000_011_product_images_insert_policy.sql`; tracked | Present | Current source present; remote statement text not compared in this phase | **D** | Not assessed | Preserve; no replay or history change absent reviewed schema evidence. | EVID-002, EVID-003, EVID-006, EVID-013 |
| `20260601110700` | `supabase/migrations/20260601110700_012_fix_storage_objects_policies.sql`; tracked | Present | Current source present; remote statement text not compared in this phase | **D** | Not assessed | Preserve; no replay or history change absent reviewed schema evidence. | EVID-002, EVID-003, EVID-006, EVID-013 |
| `20260601111400` | `supabase/migrations/20260601111400_013_update_storage_insert_policy.sql`; tracked | Present | Current source present; remote statement text not compared in this phase | **D** | Not assessed | Preserve; no replay or history change absent reviewed schema evidence. | EVID-002, EVID-003, EVID-006, EVID-013 |
| `20260718000000` | No local migration file; recovered SQL retained only as inert evidence | **Remote-only** | **B** remote statement array and exact-path Local History snapshot agree; Git file absent | **D** | **A** expected effects present now; causal attribution **D** | Unsafe to replay; leave ledger untouched; no applied/reverted repair. | EVID-002, EVID-003, EVID-004, EVID-005, EVID-006, EVID-007, EVID-009, EVID-010, EVID-014, EVID-017 |
| `20260806000100` | `supabase/migrations/20260806000100_harden_payment_verification.sql`; tracked | Present | Current source present; exact historical source/execution comparison not captured here | **D** | Not rechecked in this phase; prior report only | Do not infer safe replay from matching version; review separately before any change. | EVID-002, EVID-003, EVID-006, EVID-013, EVID-016 |
| `20260806000200` | `supabase/migrations/20260806000200_enable_order_payment_realtime.sql`; tracked | Present | Current source present; exact historical source/execution comparison not captured here | **D** | Not rechecked in this phase; prior report only | Do not infer safe replay from matching version; review separately before any change. | EVID-002, EVID-003, EVID-006, EVID-013, EVID-016 |
| `20260806000300` | `supabase/migrations/20260806000300_admin_fulfillment_workflow.sql`; tracked | **Local-only** | Current source present; missing remote registration does not prove non-execution | **D** | Prior Phase 4.7 reported columns present but intended RPC absent and payment function differs; not freshly queried | Do not push. Approve intended behavior and compare target schema before a new forward-only migration. | EVID-002, EVID-003, EVID-006, EVID-013, EVID-016 |
| `20260906202400` | `supabase/migrations/20260906202400_create_notification_preferences.sql`; tracked | **Local-only** | Current source present; missing remote registration does not prove non-execution | **D** | Prior Phase 4.7 reported table shape plus extra policies/ACL; not freshly queried | Do not push or mark applied without full ACL/policy review and owner approval. | EVID-002, EVID-003, EVID-006, EVID-013, EVID-016 |
| `20261106000100` | `supabase/migrations/20261106000100_create_notification_center.sql`; untracked | **Local-only** | Current worktree source present; no remote registration; no execution claim | **D** | Not assessed | Keep pending; do not deploy as part of this reconciliation. | EVID-002, EVID-003, EVID-006, EVID-013 |

**Inventory conclusion:** No row is declared safely applied, reverted, or
replayable solely from version pairing. The three local-only entries and the
empty invalid migration are separate blockers from `20260718000000`. Prior
report statements about schema effects on non-target migrations are not
rechecked and remain conditional. [EVID-002, EVID-003, EVID-006, EVID-016]

## 6. Workflow and test evidence

The current workflow pins CLI `2.117.0`. It validates local migration files,
compares migration-list output with the complete version ledger, and returns
before `db push` for local validation failures, remote-only/invalid versions,
or incomplete/mismatched ledger output. Push also requires an approval token
bound to project and migration hashes and a separate explicit confirmation.
The workflow source and test hashes/status are recorded in EVID-012.

`npm run test:supabase-workflow` exited 0: **14 tests passed, 0 failed**.
The named test `remote-only migrations are reported and block push` asserts
that a remote-only `20260718000000` prevents the `db push` call. The tests use
mocked CLI results; no test ran against the database. [EVID-011, EVID-012]

The local validator found 18 files and the empty invalid `20260531` file.
The remote snapshot found 16 versions; migration-list status shows the one
remote-only target and three local-only versions. The current production push
gate is therefore not satisfied, even before a reviewed pending migration
could be approved. No `supabase:status`/`supabase:push` workflow command was
run in this evidence capture; direct read-only CLI queries and mocked tests
were used. [EVID-002, EVID-003, EVID-006, EVID-011, EVID-012]

## 7. Reconciliation options and cleanup-action audit

| Proposed action | Supporting evidence | Contradicting evidence | Assumptions / unresolved uncertainty | Approval required |
|---|---|---|---|---|
| Leave target ledger entry untouched (**recommended**) | Version registered; SQL authentic; expected effects present; execution unknown. [EVID-003, EVID-004, EVID-005, EVID-007, EVID-009, EVID-014] | No authoritative evidence contradicts retaining the observed record. | Keeping it blocks current production push; it does not claim execution. | Project/database owner acknowledges and keeps deployment blocked. |
| Mark target applied (**not recommended**) | Catalog currently matches intended final state. [EVID-005] | No apply receipt; repair may write ledger metadata without executing SQL; entry is already registered. [EVID-013, EVID-016] | Assumes catalog state is attributable to this SQL, which is not established. | Formal DBA/project-owner approval after new authoritative evidence; not justified now. |
| Mark target reverted (**not recommended**) | No direct support. | Entry exists and expected effects are present. [EVID-003, EVID-005] | Non-execution is not proven; removing the row could cause future replay. | Authoritative evidence of non-execution plus human approval; currently unmet. |
| Replay recovered SQL (**not recommended**) | Expected final objects are present. [EVID-005] | The SQL drops/recreates the constraint; `IF NOT EXISTS` does not validate same-named definitions; duplicated status indexes already exist. [EVID-004, EVID-005] | Replay would not establish provenance and could conceal drift. | No approval path recommended for replaying this historical migration. |
| New forward-only changes (**conditional design/staging only**) | Current baseline is captured; forward-only work avoids reusing the historical version. [EVID-005, EVID-014] | Current workflow blocks production push; local migration validation and other discrepancies remain. [EVID-002, EVID-006, EVID-011, EVID-012] | Future SQL must be genuinely new and tested against exact current definitions. | Owner/DBA review, exact SQL approval, staging validation; a production exception needs separate review. |
| Production migration push/deployment (**NO-GO**) | Remote-only target, local-only versions, invalid empty file, and fail-closed tests. [EVID-002, EVID-003, EVID-006, EVID-011, EVID-012] | None sufficient to override these blockers. | Do not weaken workflow gates to obtain a green status. | All history/local validation blockers formally reconciled and approved; no such approval is granted here. |

For any future approved operation: capture pre-change definitions and the
complete ledger snapshot; verify exact linked project identity; compare local
history and file hashes; review exact SQL diff; obtain explicit approval; test
in staging first; stop on drift; never run production `db reset`; and never use
ledger repair as a substitute for SQL execution. Any history change must record
the evidence and rationale. [EVID-002, EVID-003, EVID-005, EVID-012, EVID-017]

## 8. Capture safety and integrity audit

- Database access was limited to `--linked` migration metadata queries and a
  catalog-only `SELECT` for the specified `orders` objects. No recovered SQL
  or write statement was executed. [EVID-002–EVID-005, EVID-017]
- No customer rows, profiles, orders, payment information, names, email
  addresses, UUIDs, or other customer personal data were queried or captured.
- No credentials, access tokens, connection strings, or environment-variable
  values were read or captured.
- The recovered SQL is preserved as inert evidence only in a `.txt` file and
  the remote ledger JSON. No migration source was created or restored.
  [EVID-004, EVID-007, EVID-008]
- No migration repair, push, reset, pull, deployment, schema change, or data
  write was performed. CLI version remained pinned to `2.117.0`.
  [EVID-011, EVID-012]
- Pre-capture status is recorded in EVID-001. Post-capture source/worktree
  verification is in EVID-015. Any pre-existing unrelated changes remain
  untouched.
- The evidence manifest covers every artifact in
  `outputs/phase-4.8-evidence/` except the manifest itself. Artifact hashes,
  ID/path resolution, and reference checks were recalculated before completion.

## 9. Remaining open questions

1. Did the recovered SQL execute, and if so, by which method, actor, and at
   what time? **Open / D.** The current ledger, Local History, and catalog
   cannot answer these questions. [EVID-004, EVID-005, EVID-009, EVID-013]
2. Are Dashboard SQL Editor history, project audit/deployment events, or
   backup/PITR metadata now accessible to an authorized project owner? **Open
   / D.** They were not accessible through the tools used here; do not report
   them as newly searched. [EVID-013, EVID-016]
3. What is the approved reconciliation of the independent invalid and
   local-only/remote-only migration discrepancies? **Open.** The evidence
   supports leaving them visible, not inventing execution history.
   [EVID-002, EVID-003, EVID-006]

## Final decision

**RECONCILIATION CONDITIONALLY READY.** Use the exact catalog snapshot only as
a reviewed baseline for forward-only design and staging. Leave
`20260718000000` unchanged; do not mark it applied or reverted and do not
replay it. Execution and causal attribution remain unresolved. Production
`supabase db push` and deployment are **NO-GO** until all ledger and local
validation discrepancies receive a formally approved, staging-tested
reconciliation path. [EVID-002–EVID-017]
