# Phase 4.8 — Migration History Cleanup & Forward-Only Design

**Decision:** Preserve historical evidence; reconcile discrepancies individually. No migration, application, workflow, database, or history changes are authorized by this design.

## 1. Discrepancy inventory and treatment

The captured comparison has 18 local files and 16 remote versions: 15 version matches (one invalid), one remote-only version, and three local-only versions. “Matched” means version only; it is not proof of SQL execution or matching content. Execution confidence for every migration remains unverified unless authoritative execution records establish otherwise. [EVID-002, EVID-003, EVID-006, EVID-013]

| Version | Local / remote state | Recommended treatment |
|---|---|---|
| `20260531` | Empty, invalid 8-digit tracked file / remote version present | Preserve unchanged as historical evidence. Do not delete, rename, fill with invented SQL, or repair based only on the empty file. Its validation failure must be handled through a separate owner-approved historical exception or evidence-backed reconciliation. [EVID-002, EVID-003, EVID-006, EVID-010] |
| `20260531052520` | Local and remote | Preserve history. Source changed in Git; live status constraint includes `refunded`, but attribution to a specific historical revision is not established. Do not rewrite or replay. [EVID-005, EVID-006, EVID-010, EVID-014] |
| `20260531052521` | Local and remote | Keep unchanged; no version-only assumption of execution or replay safety. [EVID-002, EVID-003, EVID-006] |
| `20260531052522` | Recovered untracked local file / remote | Preserve as source recovery, not proof of execution. Do not execute or reclassify based only on the restored file. [EVID-006, EVID-010, EVID-016] |
| `20260531052523`–`20260531052528` | Local and remote | Preserve each historical file and ledger entry. Do not rewrite or replay based only on version matches. [EVID-002, EVID-003, EVID-006] |
| `20260601105000`, `20260601110700`, `20260601111400` | Local and remote | Preserve each historical file and ledger entry; no execution claim from matching versions. [EVID-002, EVID-003, EVID-006] |
| `20260718000000` | No local migration file / remote-only | Leave the ledger untouched. Do not mark applied/reverted, recreate a same-version migration, or replay recovered SQL. Execution and causality remain unproven despite authentic recovered SQL and matching current schema effects. [EVID-002–EVID-005, EVID-007, EVID-009, EVID-013, EVID-014] |
| `20260806000100`, `20260806000200` | Local and remote | Preserve; do not infer execution details or replay safety from the version match. [EVID-002, EVID-003, EVID-006] |
| `20260806000300` | Local-only | Keep pending; do not push or mark applied to skip it. Prior findings report missing intended RPC/live behavior differences. Design any desired behavior as a separate, reviewed forward-only change. [EVID-002, EVID-003, EVID-006, EVID-016] |
| `20260906202400` | Local-only | Keep pending. Do not push or mark applied without review of the prior-reported extra policies and broad grants. [EVID-002, EVID-003, EVID-006, EVID-016] |
| `20261106000100` | Untracked local-only | Keep pending and out of any unrelated reconciliation. Do not deploy it as part of this cleanup. [EVID-002, EVID-003, EVID-006] |

No migration is classified as safely applied, reverted, or replayable solely from its filename, ledger entry, or current schema. [EVID-002–EVID-016]

## 2. Forward-only migration strategy

For genuinely new database behavior:

1. Keep `20260718000000` and all existing historical SQL/ledger records untouched.
2. Base design on the captured target catalog, then validate the exact intended definitions in an authorized staging environment before authoring deployment SQL. The existing column is nullable `text`; the named status constraint is validated and includes `refunded`; two valid btree indexes already cover `order_status`. [EVID-005]
3. Use a new unique valid 14-digit UTC version for new behavior. Do not reuse, backdate, or rewrite an old version.
4. Make changes only for the new requirement. Avoid name-only `IF NOT EXISTS` assumptions: compare existing object definitions and stop on incompatible drift. Do not drop/recreate the status check or add/drop either index without a separately reviewed need. [EVID-004, EVID-005]
5. Test the exact forward migration and workflow against staging first. Production remains blocked until all ledger and local-validation discrepancies have an approved, auditable reconciliation route. The current workflow correctly fails closed for remote-only and invalid/local validation discrepancies; do not bypass it. [EVID-002, EVID-006, EVID-011, EVID-012]

## 3. Empty `20260531` file decision

**Decision: preserve it byte-for-byte; do not delete, rename, populate, or repair it in this phase.** It is a tracked zero-byte file whose eight-digit version fails the current local validator, while the remote ledger also contains `20260531`. The file alone does not establish whether any SQL was historically associated with that version. [EVID-003, EVID-006, EVID-010]

Its invalid/empty state is a real deployment gate, not permission to manufacture history. Any future resolution must be a separate owner-approved decision with recorded evidence. If history remains uncertain, retain the file and record that uncertainty; do not let an exception treat it as executable SQL. [EVID-006, EVID-012, EVID-013]

## 4. Historical source-integrity rules

- Never edit, rename, delete, backdate, or reconstruct a historical migration to make local and remote versions appear consistent.
- Keep recovered source clearly identified as recovery evidence, not as proof it ran. In particular, `20260531052522` is a recovered untracked source; the `20260718000000` Local History copy remains inert evidence, not a restored migration. [EVID-006, EVID-007, EVID-009, EVID-010]
- A version match establishes only that a version is represented on both sides; a missing local file or remote version does not prove execution/non-execution. [EVID-002, EVID-003, EVID-013]
- Record each approved history change with the exact project, migration version, immutable before/after ledger snapshots, source hashes, rationale, approver, and explicit statement of what is and is not known.
- Never use migration repair as a substitute for SQL execution or as a shortcut to clear a deployment gate. [EVID-013, EVID-016]

## 5. Duplicate index warning

The live catalog has both `idx_orders_order_status` and `idx_orders_status`, each a valid, ready, non-unique btree index on `public.orders(order_status)`, owned by `postgres`. The historical base migration source creates `idx_orders_status`. Do not blindly create, rename, or drop either index. Any optimization requires separate query/workload evidence, staging validation, and explicit approval. The presence of both does not establish which migration created either one. [EVID-005, EVID-010, EVID-014]

## 6. Workflow improvements

The existing workflow’s fail-closed behavior is appropriate and should remain. Its tests explicitly verify a remote-only version blocks `db push`; all 14 tests passed. [EVID-011, EVID-012]

Before any future production use, improve or supplement the operator-facing report—not the safety gate—to show a per-version discrepancy disposition and separately distinguish version match, SQL-content match, execution evidence, and schema-effect evidence. If an exception is ever designed, scope it to an exact project/version and reviewed hashes, require explicit human approval, log its use, and prove in staging that it cannot replay historical SQL. Do not implement such an exception as part of this design. [EVID-002–EVID-016]

## 7. Ordered cleanup and approval sequence

1. **Freeze history:** Keep all captured migration files and remote entries unchanged; do not replay, repair, push, or deploy. [EVID-001, EVID-006, EVID-015]
2. **Owner review:** Review the evidence register and decide each discrepancy independently. Keep execution and attribution unknown where no authoritative receipt exists. [EVID-003, EVID-004, EVID-013]
3. **Resolve local validation:** Obtain explicit owner direction for the empty `20260531` entry without deleting or fabricating its source. Separately review the three local-only migrations; do not batch their resolution with the target version. [EVID-002, EVID-003, EVID-006, EVID-016]
4. **Approve only new requirements:** If new schema behavior is needed, approve a forward-only migration with a new version and exact diff; preserve the target version unchanged. [EVID-004, EVID-005]
5. **Staging gate:** Validate the complete candidate ledger, local migration inventory, object definitions, and pinned CLI behavior in staging. Stop on any drift or unexpected version. [EVID-005, EVID-011, EVID-012]
6. **Production gate:** Require project/database owner approval, complete snapshot review, a documented disposition for every discrepancy, and a tested workflow path before any production push or deployment. This report grants no such approval. [EVID-002, EVID-003, EVID-012, EVID-017]

## 8. Final GO / NO-GO

| Activity | Decision |
|---|---|
| Preserve current evidence and historical sources | **GO** |
| Design genuinely new forward-only changes | **CONDITIONAL GO** — reviewed requirement, new version, staged validation |
| Reconcile history through repair or rewrite | **NO-GO** — no execution evidence supports changing `20260718000000`; no approval for any history edit |
| Replay recovered `20260718000000` SQL | **NO-GO** |
| Production `supabase db push` | **NO-GO** — remote-only, local-only, and invalid/empty migration discrepancies remain; workflow blocks them |
| Production deployment | **NO-GO** |

**Decision:** Preserve the evidence and leave `20260718000000` untouched. Proceed only with separately approved, staged forward-only design. Production push and deployment remain blocked until every discrepancy has an evidence-backed, owner-approved disposition.
