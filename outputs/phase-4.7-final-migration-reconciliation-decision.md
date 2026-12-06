# Phase 4.7 — Final Migration Reconciliation & Production Readiness Decision

**Decision date:** 2026-11-06\
**Migration:** `20260718000000_add_payment_reference_and_fix_order_status.sql`\
**Supabase CLI:** `2.117.0`\
**Verdict:** **RECONCILIATION CONDITIONALLY READY**

## 1. Executive decision

Leave the remote migration ledger entry untouched. Do not mark the migration
applied or reverted, and do not replay its SQL. The recovered SQL is authentic
and its intended final effects are present in the live catalog, but neither
fact proves how, when, or by whom those effects were produced. The historical
execution fact remains unresolved.

The current orders schema is sufficiently defined to serve as a **reviewed
baseline for designing future forward-only changes**. That is not equivalent
to a reconciled migration history or permission to deploy. The current workflow
fails closed on remote-only migrations; its test suite confirms that this
version prevents a push. Local migration validation also currently fails on
the empty, invalidly named `20260531_003_storage_buckets.sql`.

Proceed with authorized read-only evidence collection and isolated staging
validation. New migrations may be designed only for genuinely new changes,
using a new version and a reviewed baseline. Production migration push and
deployment remain **NO-GO** until all ledger and local-validation blockers are
formally reconciled under an approved process.

## 2. Prior evidence reviewed

| Evidence | Finding and use in this decision |
|---|---|
| [Phase 4.5 provenance investigation](./phase-4.5-migration-20260718000000-provenance-investigation.md) | The remote ledger row contains the migration name and four SQL statements. The later VS Code Local History snapshot is bound to the exact versioned migration path and matches the ledger statements. This establishes strong SQL authenticity, not execution. |
| Phase 4.6 execution-attribution review | The report was not present in the accessible workspace. The user-provided conclusion—that execution and causal attribution remain unprovable—is retained without upgrading it to a fact about execution. |
| Phase 4.4 Final Remediation Design | No separate artifact was available. Phase 4.5 records that it could not locate one. No design findings are inferred from its title. |
| [Migration workflow documentation](../docs/SUPABASE_MIGRATIONS.md) | Documents the fail-closed remote-only policy and prior complete-ledger snapshot. Some historical paragraphs still say the migration source was not found; those statements predate and are superseded by Phase 4.5's recovery. |
| Workflow implementation and tests | Reviewed `scripts/supabase-workflow.mjs`, `scripts/supabase-workflow.test.mjs`, and the `package.json` scripts. The CLI remains pinned to `2.117.0`. The targeted workflow suite passes: 14 tests, 0 failures. |
| Historical migration source | `20260531052520_002_production_schema_refinements.sql` already defines `order_status` to include `refunded` and creates `idx_orders_status` on `orders(order_status)`. This is independent evidence that the `refunded` check value is not unique to the unknown migration. |

Phase 4.5's recovered statements are: add nullable `payment_reference text` if
absent; drop and recreate `orders_order_status_check` with `refunded`; and
create `idx_orders_order_status` if absent. Do not treat this recovered source
as evidence that the statements ran.

## 3. Current schema baseline

On 2026-11-06, read-only catalog queries through the linked Supabase project
inspected only the target orders objects and exact migration metadata. No
application records or customer data were queried.

| Object | Current definition / state | Comparison and limits |
|---|---|---|
| `public.orders` | Owner `postgres`; RLS enabled; RLS not forced. | Relation metadata only; not evidence of migration execution. |
| `public.orders.payment_reference` | `text`, nullable, no default, not generated, not identity. | Matches the recovered `ADD COLUMN IF NOT EXISTS payment_reference text` final state. Catalog state does not establish provenance. |
| `orders_order_status_check` | Validated, non-deferrable `CHECK (order_status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'processing'::text, 'shipped'::text, 'delivered'::text, 'cancelled'::text, 'refunded'::text]))`. The table owner is `postgres`. | Semantically matches the recovered status set. The earlier local base migration already included `refunded`, so the value cannot be uniquely attributed to this version. |
| `idx_orders_order_status` | `CREATE INDEX idx_orders_order_status ON public.orders USING btree (order_status)`; owner `postgres`; valid and ready. | Matches the recovered index definition. |
| `idx_orders_status` | `CREATE INDEX idx_orders_status ON public.orders USING btree (order_status)`; owner `postgres`; valid and ready. | A second valid btree index on the same column is also present and is created by the historical base migration source. Do not blindly create, drop, or attribute either index; assess redundancy and workload separately before any approved index change. |
| Remote ledger row | Version `20260718000000`; name `add_payment_reference_and_fix_order_status`; four stored statements. | Confirms current registration and stored SQL. The inspected metadata does not establish actor, timestamp, execution method, or causal attribution. |

**Baseline conclusion:** All three intended final effects are present and match
the recovered SQL's final definitions. This is strong current-state evidence,
not proof that this migration produced those effects. A possible manual SQL
execution, ordinary migration execution, history repair, or other change
remains consistent with the available evidence.

## 4. Ledger treatment and option evaluation

### Option A — Leave the remote ledger entry untouched (**recommended now**)

This preserves the observed record without making an unsupported claim about
execution. It avoids fabricating a rollback or replay history.

**Operational consequence:** The local repository has no migration file for
this remote version. The current workflow identifies it as remote-only and
blocks `supabase:push`; leaving it untouched does not make production pushes
available. The local/remote history must remain visibly unresolved until a
reviewed reconciliation path is approved.

### Option B — Mark the migration applied (**not recommended**)

The remote version is already registered and has four SQL statements in its
ledger row. A further `migration repair --status applied` would not prove
execution and could only alter or reaffirm history metadata. Restoring a local
file under the old version could make version lists appear matched, but the
workflow compares versions, not the remote SQL contents; that would risk
presenting an unproven execution history as reconciled. The current catalog
state alone is insufficient justification.

### Option C — Mark the migration reverted (**not recommended**)

No evidence establishes that the SQL was never run. The matching live effects
are present. Removing the ledger row could cause a later deployment to treat
the migration as pending and replay its SQL. Although some statements use
`IF NOT EXISTS`, the constraint drop/recreate changes a live constraint and is
not a safe basis for blind replay. A revert would also create a false history
claim.

### Option D — Forward-only reconciliation (**future direction, gated**)

Future, genuinely new changes can be designed against the observed catalog
baseline with a new timestamped migration. This avoids replaying or rewriting
the historical version and can preserve the explicit note that execution is
unknown.

This is a safe **design and staging direction**, but it does not bypass the
current production gate: `supabase:push` rejects remote-only versions before
the approval token or CLI push stage. Do not create a same-version placeholder
or weaken the gate. If production push is later proposed while the version
remains unresolved, first obtain explicit owner approval for a narrowly scoped,
auditable exception and prove in isolated staging that both the workflow and
the pinned CLI behave safely. An exception is not authorized by this report.

### Replay recovered SQL (**not recommended**)

Replay is unnecessary for the observed final schema, and the migration's
execution status is unknown. Replaying would drop and recreate the live
constraint. The `IF NOT EXISTS` clauses do not validate that same-named
existing objects have the intended definitions and could conceal schema
drift; in the current catalog the exact named index is present, so its create
statement would no-op. Replay would not resolve attribution.

## 5. Decision matrix

| Decision | Recommendation | Evidence | Risk | Approval required |
|---|---|---|---|---|
| Leave ledger untouched | **Do this now** | Entry and four statements are present; execution remains unproven. | Push remains blocked; this is intentional fail-closed behavior. | Project/database owner acknowledges unresolved history and deployment block. |
| Mark applied | **Do not do now** | Existing entry is registered; no execution receipt. A local matching file would only reconcile version representation, not prove execution. | Misleading history; repair is not SQL execution. | Formal DBA and project-owner decision with documented rationale; still not recommended on current evidence. |
| Mark reverted | **Do not do** | No proof the SQL was not executed; final effects are present. | False history and possible later replay. | Authoritative evidence of non-execution plus explicit owner approval; current evidence does not meet this gate. |
| Replay recovered SQL | **Do not do** | Current schema already matches expected final state. | Constraint replacement, drift concealment by name-only `IF NOT EXISTS` checks; no attribution benefit. | Separate approved change plan, staging proof, rollback plan; no basis to replay this historical version. |
| Forward-only reconciliation | **Preferred future design path, conditional** | Current object definitions are catalog-verified; historical version is left unchanged. | Standard production workflow still blocks; other migration discrepancies also require reconciliation. | DBA/application-owner review, staging validation, exact SQL approval, and a formally approved deployment route. |
| Production migration push | **NO-GO** | Workflow code blocks remote-only and invalid versions; test explicitly asserts no CLI push on remote-only. | Unresolved history plus current invalid local migration source. | All history/local validation blockers cleared under an approved process; exact project, ledger, and SQL diff reviewed. |

## 6. Future migration safety plan

For any future migration touching these objects:

1. **`payment_reference`:** Do not add it again blindly. Verify the existing
   type, nullability, default, generated/identity state, and dependencies in
   staging and the target before drafting. Stop if the target differs from the
   reviewed baseline; `ADD COLUMN IF NOT EXISTS` alone can hide a conflicting
   existing definition.
2. **Order status constraint:** Do not blindly drop and recreate
   `orders_order_status_check`. Verify its exact definition and validation
   state first. If a genuinely new allowed value or invariant is required,
   write a new forward-only migration that changes only the reviewed
   definition and validates existing data safely.
3. **Status indexes:** Do not blindly recreate `idx_orders_order_status` or
   `idx_orders_status`. Both currently exist on the same column. Review query
   plans, index usage, and the intended naming/ownership before proposing any
   index addition or removal. Any cleanup is a separate, reviewed change.
4. Use a new valid 14-digit UTC migration version for new behavior. Never reuse
   `20260718000000` for different SQL, backdate a replacement, or rewrite
   historical migration files to make the ledger look consistent.
5. Compare the exact target definitions with the approved staging baseline.
   Include explicit assertions or reviewed guards where schema drift would
   make the migration unsafe. Stop on any unexpected definition; do not make
   the migration silently accept an incompatible object.
6. Keep unrelated pending migrations out of the change. Review the full
   migration set and exact SQL diff before any production operation.

## 7. Migration workflow compatibility review

The current workflow pins `supabase@2.117.0`. `supabase:status` performs local
file validation, compares `supabase migration list` output with a complete
read-only migration-ledger query, and fails on malformed/incomplete results,
invalid versions, or unresolved remote-only versions. `supabase:push` repeats
those checks immediately before it can call `supabase db push --linked`.
History approval and explicit push confirmation are required only after the
history checks pass; they do not override remote-only or invalid-version
failures.

The workflow test `remote-only migrations are reported and block push` checks
that a remote-only `20260718000000` causes a nonzero result and that no `db
push` command is invoked. All 14 workflow tests passed in this review.

The current local validator reports 18 migration files and two validation
errors for `20260531_003_storage_buckets.sql`: its version is not a valid
14-digit UTC timestamp, and the file is empty. The last complete ledger
inventory recorded in `docs/SUPABASE_MIGRATIONS.md` also listed this target as
remote-only, with separate local-only versions. Confirm the full ledger again
only in a later approved status review; this phase did not run `supabase:status`
or a push.

**Compatibility conclusion:** The current workflow correctly blocks this
deployment and should not be weakened to make it pass. A local migration
history cannot safely represent the observed baseline by inventing a matching
historical file. The workflow currently has no exception mechanism. No
exception is required to author or test a forward-only migration in an
isolated environment, but production pushing while this remote-only entry
remains unresolved would require a separately designed and explicitly
approved exception—or another evidence-backed reconciliation decision. Any
proposed exception must be limited to the exact project and version, record
immutable local/remote snapshots and the rationale, require explicit human
approval, and be validated against the pinned CLI in staging. It must not
permit replay of this migration.

## 8. Production readiness matrix

| Activity | Decision | Conditions / reason |
|---|---|---|
| Further read-only investigation | **GO** | Authorized owner may inspect Dashboard SQL Editor history, audit/deployment events, or backup metadata if available. Preserve source, time, actor, and execution evidence separately. |
| Staging validation | **GO** | Use an isolated, non-production environment with a reviewed schema/ledger baseline. Validate forward-only behavior and workflow/CLI interaction without production credentials or customer data. Do not use production reset or repair commands. |
| Creating new forward-only migrations | **CONDITIONAL GO** | Only for a genuinely new approved change; use a new version, review exact schema drift, keep `20260718000000` untouched, and validate in staging. No migration file is created in this phase. |
| Migration history repair | **NO-GO now** | No authoritative execution or non-execution evidence justifies changing this history. A repair is not a substitute for executing SQL. |
| Production `supabase db push` | **NO-GO** | The remote-only entry blocks the current workflow; local validation also fails on the empty invalid-version migration. No override is approved. |
| Production deployment | **NO-GO** | Migration history and local validation are unresolved. Valid current schema does not establish trustworthy history or deployment readiness. |

## 9. Required approvals and evidence gates

Before any future production reconciliation or push:

- The project owner and database owner must confirm the exact linked Supabase
  project identity and authorize the proposed operation.
- Preserve a complete remote migration ledger snapshot, including a row count,
  and record the local migration inventory and file hashes.
- Capture pre-change definitions for the column, constraint, all relevant
  indexes, dependencies, and ownership. Compare those definitions with the
  reviewed staging baseline.
- Review the recovered SQL and provenance evidence without treating the
  ledger row as execution proof. Record the unresolved actor, method, and
  execution-time uncertainty unless authoritative records close it.
- Review the exact proposed SQL diff and require explicit human approval.
- Validate on staging first, including the behavior of Supabase CLI `2.117.0`
  with the intended ledger state. Stop on any unexpected schema or ledger
  drift.
- If an exception is proposed, scope it to the exact project reference and
  exact migration version, bind it to reviewed hashes/snapshots, require
  explicit approval, log its use, and verify it cannot cause historical SQL
  to replay.
- Preserve a rollback/containment plan and record the reason, approver, and
  evidence for every approved history or schema change.

## 10. Rollback and operational safeguards

Any later approved implementation must capture the pre-change schema
definitions, verify the linked project identity, preserve the full ledger
snapshot, validate local migration history, and review the exact SQL diff. It
must require explicit human approval and pass staging first. Stop on
unexpected schema drift. Never run `db reset` against production; never use
ledger repair as a substitute for SQL execution; and record the evidence and
rationale for every approved history change. Prefer forward-compatible
changes; any destructive operation needs its own backup, rollback, and
recovery review.

## 11. Limitations and unresolved uncertainties

- The authentic recovered SQL, ledger registration, and current expected
  schema effects are established. **Actual SQL execution and causal
  attribution remain unproven.**
- The migration ledger metadata and current schema do not identify the actor,
  exact execution time, or whether the recorded SQL was run through migration
  execution, manually, or not at all.
- The Phase 4.6 report and Phase 4.4 design were unavailable as files in this
  workspace; the Phase 4.6 conclusion was supplied in the request and is
  preserved as such.
- Project audit/deployment history, SQL Editor history, and backup/PITR
  metadata were not re-investigated in this phase. Phase 4.5 documents those
  sources as inaccessible at that time; their current availability is unknown.
- This phase queried the exact migration row and target catalog objects, but
  did not fetch a fresh complete migration ledger, inspect customer records,
  or assess unrelated application behavior.

## 12. Safest next implementation phase

If production progress is required, the next phase should be an owner-approved
**reconciliation implementation plan**, not a repair or replay. First obtain
any newly available authoritative execution evidence. In parallel, resolve
the independent local validation issue and review every current local-only
and remote-only version using a complete read-only status check. If execution
provenance remains unavailable, keep the uncertainty explicit and have the
database/project owners decide whether a narrowly scoped, auditable
forward-only deployment exception is acceptable. Validate that path in
staging with CLI `2.117.0`; do not implement it until approved.

## Final decision statement

**RECONCILIATION CONDITIONALLY READY.** Leave `20260718000000` unchanged and
do not replay it. The verified orders schema may be used as a reviewed
starting baseline for new forward-only design and staging, but production
`db push` and deployment remain **NO-GO** until the unknown execution history,
the current local validation failure, and all ledger discrepancies are
addressed through an explicitly approved, tested reconciliation path.
