# Unified server structure proposal

## Implemented in this pass

```text
server/src/
├── routes/
│   ├── api.routes.js
│   └── registrars/
│       ├── hr.routes.js
│       ├── security.routes.js
│       └── workflow.routes.js
└── modules/
    ├── employee-directory/        # internal shared lookup service
    ├── hr/
    │   ├── recruitment/
    │   ├── employee-services/
    │   ├── letters/
    │   ├── reports/
    │   └── talent-management/
    ├── users/
    │   ├── user-management/
    │   └── profile-image/
    ├── workflow-manager/          # existing V1 product
    └── workflow-manager-v2/       # separate V2 product, grouped by capability
```

This keeps API assembly shallow, groups HR composition with its existing subdomains, and leaves
business-specific query rules with the feature that owns them. The route layer stays the security
boundary; the shared employee service is an internal capability rather than a new public API.

## Follow-up recommendations

1. Add automated import-cycle and module-boundary checks with a separately reviewed dependency or a
   small in-repository checker. Start with reporting-only output so existing exceptions can be
   reviewed before enforcing the rules.
2. Inventory remaining employee pickers with owners and observed criteria (current flag, active
   assignment, hierarchy, privilege, historical rows, search matching, and result cap). Share only
   methods whose semantics match exactly, with feature-level regression tests.
3. Add repository contract tests around the complex scoped lookups before any extraction. Do not
   collapse all “employee search” methods into a single generic query builder.
4. Remove empty legacy HR directory placeholders after the workspace ACL allows deletion; their
   populated replacements are under `hr/recruitment`, `hr/employee-services`, `hr/letters`,
   `hr/reports`, and `hr/talent-management`.

## Acceptance checks

- `npm run check` passes from `server/`.
- Existing HR and Workflow V2 route tests pass, so route guards, response contracts, and behavior
  stay intact.
- New employee-directory tests cover current-employee filters, bounded result counts, query
  escaping, Share an Idea's separate assignment policy, and its response mapping.
- `git diff --check` and `git diff --cached --check` pass without staging unrelated work.
