# Business Unit Rename: IPP/FPP to AAP/PKG

## Decision and scope

| Existing BU | New code | Fusion display name | APP |
| --- | --- | --- | --- |
| IPP (non-food) | AAP | AAP BU | Unchanged |
| FPP (food) | PKG | PKG BU | Unchanged |

The rename applies to the modern application areas and current Fusion-facing names. CI3,
old legacy areas, and `zamil-attendance/` are reference-only and are excluded. Existing
record IDs, Fusion organization IDs, supplier-site identifiers, COA Company segments, and
already-issued document numbers remain stable. Historic IPP/FPP values are accepted during
the compatibility period and displayed/authorized as AAP/PKG.

## Where values come from

| Area | Source and behavior | Fixed values / change surface |
| --- | --- | --- |
| ExpenseHub | New application records and scopes use canonical `AAP`, `PKG`, and `APP`. Fusion BIP employee, trip, payee, and Quick Pay feeds return BU names/codes and are normalized on ingest. Existing IPP/FPP records and scopes remain readable and match the renamed BU. | The shared BU union/list in `expensehub/packages/shared/src/reference.ts` drives fixed Zod `z.enum(BUSINESS_UNITS)` API schemas. Oracle mirror-table columns use `VARCHAR2` with `CHECK` constraints in migrations `001_mirror.sql`, `002_setup.sql`, `003_claims.sql`, and `007_bu_scope.sql`; source constraints permit canonical codes and historical values. No native SQL `ENUM` was found. Migrations have not been applied. |
| Fusion Payables | Fusion BU display names sent with invoices are resolved from the current system option and normalized from historical names. | `AAP BU`, `PKG BU`, and `APP BU` are explicit mapping values. COA Company segments (`IPP`/`FPP`) and supplier sites (`IPP-EMP`/`FPP-EMP`) are separate Fusion identifiers and are deliberately retained. |
| TrainingHub | Fusion BIP employee rows supply BU values. The API normalizes historical codes before using/displaying the employee business unit. | `traininghub/apps/api/src/domain/business-units.ts` owns the code compatibility mapping; the BIP query uses current Fusion BU names. The checked-in `BU_CODE` column is `VARCHAR2(30)` with no BU `CHECK`/enum constraint. |
| Modern Attendance | Contractor options persist internal codes `IBM` and `Z3P`; user-visible names are mapped from those codes. Oracle repository summaries use the renamed BU labels. | `CONTRACTOR_DIVISIONS` is a static application list. No tracked database BU enum/`CHECK` was found for this area. Existing codes remain unchanged. The separate `zamil-attendance/` area is excluded. |
| HR forms and reports | Visa, interview, orientation, contractor-employee report, and Share an Idea use fixed Fusion organization IDs. Salary and warning letters can receive old division labels from Fusion employee master or saved snapshots. | IDs `300000003618177` and `300000003618190` remain unchanged and their current labels are AAP BU/PKG BU. Interview Assessment’s separate text division now offers `AAP`/`PKG`; historical `Non-Food`/`Food` values display as `AAP`/`PKG`, and new saves write the current codes. Employment Offer separately uses `300000002689294` (currently labeled PKG BU) and `300000002689307` (currently labeled AAP BU); preserve both IDs and verify their actual Fusion names before cutover because historical HR docs record conflicting label mappings. Joi/static lookup lists restrict writes/lookups to fixed IDs. Salary and warning letter response views map recognized old labels without rewriting saved rows. Other division text and numeric IDs pass through unchanged. |
| Workflow Manager V2 | Workflow conditions, saved scope bindings, and e-mail snapshots may contain old text values. | Runtime comparison and display helpers recognize old and new aliases. This keeps saved workflow configurations usable without rewriting them. |

## Database constraint findings

- The tracked ExpenseHub Oracle DDL uses `VARCHAR2` columns plus explicit `CHECK` constraints,
  not native Oracle `ENUM` types. The checked constraints enumerate permitted BU strings.
- `expensehub/db/migrations/004_finance.sql` also defines `eh_advances.business_unit` as
  `VARCHAR2(10) NOT NULL` without a BU `CHECK`; it is unconstrained at the database level in
  this source. The migration header identifies advances as a later phase.
- ExpenseHub also has static application enums backed by that shared tuple (Zod schemas). These
  are fixed API value sets and now accept/return canonical BU codes at the appropriate boundary.
- Outside ExpenseHub, no tracked BU `CHECK` constraint or SQL enum was found. TrainingHub stores
  a text `BU_CODE`; modern Attendance stores the fixed internal codes `IBM`/`Z3P`; HR uses fixed
  Fusion organization IDs in Joi/static lookup lists. These application-level sets are not proof
  of the live database constraints.
- Migration source now allows both the new codes (`AAP`, `PKG`, `APP`) and historic codes
  (`IPP`, `FPP`) where existing rows or scope bindings may still contain them.
- No migration was applied and no live Oracle schema was changed.
- A live read-only schema identity/constraint query did not complete in the available
  environment. Therefore this report cannot confirm which migrations or constraints are
  currently installed, or whether an untracked schema has additional fixed-value rules.
- Fusion BU master names and supplier-site assignments were not queried or changed. The
  source preserves the known Fusion organization IDs, but the actual rename/cutover still
  requires a read-only verification of the target pod and an approved Fusion change.

## Rollout plan and status

1. **Inventory and boundaries — complete.** Search active source, Fusion extracts, SQL DDL,
   workflow configuration handling, and product documentation. Keep CI3, old legacy, and
   `zamil-attendance/` out of scope.
2. **Compatibility layer — implemented in source.** Normalize old codes on ingestion and
   authorization; display old saved values with the new labels; accept old and new BU scope
   strings while stored workflow conditions are migrated later, if needed.
3. **New application values — implemented in source.** New ExpenseHub codes, defaults,
   seeded setup values, and generated sequence prefixes use AAP/PKG. Fusion-facing BU names
   use AAP BU/PKG BU. Existing issued numbers and identifier keys are retained.
4. **Schema compatibility — authored, not applied.** The checked-in ExpenseHub constraints
   permit both old and new values so existing rows continue to work. Before application,
   verify the exact target schema and run the repository's migration review/backup process.
5. **Fusion master cutover — pending.** Verify the target pod's current BU names and IDs,
   update the official BU names to AAP BU and PKG BU through the approved Fusion process,
   and retain the existing IDs and supplier-site keys. Re-run read-only BIP samples after
   the change before switching scheduled feeds.
6. **Post-cutover verification — pending.** Check new and historical employee feeds, saved
   Workflow Manager routes/scopes, ExpenseHub filters and Payables payloads, HR lookups,
   generated numbers, and read-only Oracle constraints. Apply DDL or data changes only
   under the required database approval and deployment plan.

## Current verification

The implementation was verified with the local client, server, ExpenseHub, TrainingHub,
and Attendance suites/builds as reported with this change. No live Fusion rename, Oracle
write, migration execution, deployment, commit, or push is part of this implementation.
