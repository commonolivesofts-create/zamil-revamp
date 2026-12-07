# Follow-up prompts

These prompts are optional follow-up work; they are not part of the current implementation.

## Employee lookup inventory

> Review every employee picker under `server/src/modules/` and produce a table of its permission,
> record scope, current/active assignment rules, employee-master source, search semantics, output
> contract, and result limit. Compare the result with `employee-directory/`. Propose consolidations
> only where the existing rules are demonstrably identical. Do not change code, permissions,
> schemas, or API contracts.

## Architecture guardrails

> Propose a minimal dependency-free check for import cycles and forbidden module imports in
> `server/src/`. First report current violations and exceptions; do not add dependencies or enforce
> a new rule until the project owner approves the proposed boundaries.
