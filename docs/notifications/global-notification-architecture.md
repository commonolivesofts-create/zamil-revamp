# Global Notification Service — Architecture Review and Plan

## Status

Architecture analysis and proposed plan only. No global-service implementation has started.

## Findings

### Application boundaries

- The primary Zamil application is a React/Vite frontend and an Express modular monolith under
  `client/` and `server/`. Its versioned API is mounted at `/api/v1`; backend services use the
  Controller → Service → Repository pattern and Oracle LOW/HIGH pools.
- The main frontend has a shared authenticated `AdminLayout` and header. The existing
  `/notifications` route is inside that shell, but its page and bell are implemented under the
  Workflow Manager V2 feature.
- TrainingHub, ExpenseHub, and the modern Attendance System are separate API/web applications in
  this monorepo, with separate runtime configuration and data layers. They validate the host Zamil
  session for SSO but retain their own service sessions and local identity representations.
- `zamil-attendance/` is the legacy CodeIgniter application. Its notification-like screens are
  operational alerts, not a general user inbox.

### Existing notification-related implementations

| Area | Current behavior | Why it is not the global inbox |
|---|---|---|
| `server/src/modules/notifications/` | Shared email delivery boundary for account recovery and composed workflow email. | It does not own persistent in-app notifications, unread state, or inbox APIs. |
| Workflow Manager V2 | Persists workflow-specific event codes in `XX_ZRV_WF2_NOTIFICATIONS`; routes are mounted under `/workflow-v2/notifications`; submission and approval services create the rows. | Schema, events, queries, and UI are coupled to WF2. |
| TrainingHub | Has `TH_NOTIFICATIONS`, `/notifications` and `/notifications/read`; its domain helper writes person-scoped messages. | It has a separate inbox/table and uses TrainingHub person IDs. |
| ExpenseHub | Has `EH_NOTIFICATIONS` and a transactional outbox/dispatcher for email and Teams delivery, including retries. | This is an outbound delivery queue, not the Zamil user-facing inbox or read-state store. |
| Attendance System | Has `/alerts` endpoints for attendance exceptions and reports. | These are analytical exception results, not persistent user-directed notifications. |
| Legacy Attendance | Contains alerts/exceptions screens. | No shared in-app notification center was found. |

The primary header currently imports the WF2 bell directly. The shared notification route likewise
renders the WF2 view and calls WF2 list, unread-count, and mark-read APIs. This is the direct source
of the scope coupling.

### Current source-module inventory

- Main server modules include authentication, user administration, access control/audit, both
  Workflow Managers, and HR operations for requisitions, interviews, employment offers, transfers,
  personnel changes, contractor/employee records, probation, orientation, sick leave, employee of
  the month, ideas, clearance, project charters, surveys, salary certificates, visas, and warning
  letters.
- Separate applications include TrainingHub, ExpenseHub, and Attendance System. Their respective
  domain APIs and data layers are independent of the primary server's service composition.
- The frontend feature registry includes common navigation, security administration, HR forms,
  employee services, both Workflow Managers, recruitment, talent management, dashboard, worklist,
  and access features.

This inventory identifies potential producers, not a mandate to notify on every CRUD operation.
Each module must explicitly select meaningful business transitions and determine recipients.

### Identity and integration constraints

- The primary API authenticates a database-backed Zamil session and derives `req.auth.userId`.
  Inbox list/read operations must always derive the recipient from this session, never from a
  caller-supplied user ID.
- TrainingHub and ExpenseHub commonly reason about employee/person IDs; the primary application
  uses its own user ID. Attendance also validates Zamil SSO. A producer contract therefore needs a
  deliberate canonical-recipient mapping rather than assuming these numeric IDs are interchangeable.
- External apps are separate processes. A direct in-process call cannot provide their delivery
  reliability. Publishing cross-process events needs authenticated service-to-service access and a
  durable retry/idempotency mechanism.
- There is no common event broker identified in the repository. Oracle transactions, service
  composition, and ExpenseHub's existing outbox/dispatcher are established patterns.

## Proposed architecture

### 1. One application-level inbox service

Keep the core service in the primary server's modular monolith, under an application-level
`notifications` module. It owns the normalized in-app notification schema, validation,
deduplication, user-scoped read APIs, and persistence. It must not import WF2 repositories, event
codes, tables, or components.

Business modules continue to own their workflow, recipient resolution, wording, and decision about
which events merit a notification. They call one injected publisher using a module-neutral contract.
The core stores and distributes notifications; it does not infer business recipients or change
source-module decisions.

### 2. Standard producer event contract

The contract should be versioned and schema-validated, with fields equivalent to:

```json
{
  "contractVersion": 1,
  "sourceModule": "EXPENSE_HUB",
  "eventType": "REPORT_APPROVAL_REQUESTED",
  "eventKey": "source-owned-stable-idempotency-key",
  "occurredAt": "ISO-8601 timestamp",
  "recipients": ["canonical-recipient-reference"],
  "category": "ACTION_REQUIRED",
  "title": "Short, user-safe title",
  "message": "Short, user-safe description",
  "target": {
    "application": "EXPENSE_HUB",
    "path": "/reports/example"
  }
}
```

`sourceModule` and `eventType` are extensible codes, not a hardcoded approval-step list. The event
contract must reject unsafe targets, oversized content, unknown contract versions, invalid
recipients, and malformed timestamps. It must not accept HTML or sensitive business payloads for
display. Deduplication is scoped to source module, event key, and recipient.

### 3. Persistence and delivery reliability

- Add a generic central inbox table with recipient, source module, event type, category, title,
  message, safe target, source event key, creation timestamp, and nullable read timestamp.
- Enforce an idempotency constraint on `(source_module, event_key, recipient_user_id)`.
- In the main modular monolith, persist the inbox rows through the same transaction boundary as
  the business transition when the module and notification store share the connection.
- For separate apps, write a producer outbox in the source transaction, then dispatch to a
  central, authenticated event-ingestion endpoint. The central endpoint validates the producer,
  resolves recipients to canonical Zamil users, and is idempotent. Retries reuse the same event
  key. Never accept event publication from an untrusted browser.
- Do not add a message broker unless deployment requirements later demonstrate that Oracle-backed
  outboxes and bounded workers are insufficient.

### 4. API and frontend

- Move user inbox endpoints to `/api/v1/notifications` (list/filter/page), `/unread-count`,
  `/:notificationId/read`, and `/read-all`. All user-facing endpoints require the existing Zamil
  session; write endpoints retain CSRF protection.
- Move the bell and center into a neutral `client/src/features/notifications/` feature. The shared
  header and `/notifications` route use only the global notification API and contract.
- Keep the page in the existing authenticated shell. Support source/category/read-state filters,
  timestamps, safe module navigation, and stable unread state. Polling or push delivery is a UI
  transport detail; it must not create producer-specific inboxes.

### 5. Migration and source adapters

1. Create the generic schema and global APIs without removing existing source data.
2. Add a compatibility migration/adapter for WF2 rows, preserving recipient, event, read state,
   timestamp, and workflow target. Keep the WF2 table until migration verification and rollout
   acceptance are complete.
3. Replace the WF2-specific header/page implementation with the global feature; WF2 publishes
   through the generic publisher.
4. Adapt TrainingHub's `notify()` producer and migrate its inbox rows; retire its local read API
   only after users and read state are verified.
5. Adapt ExpenseHub business transitions to publish in-app events while retaining its separate
   email/Teams delivery outbox. Email delivery and in-app notification state are different
   channels and must not be conflated.
6. Add Attendance notifications only for explicitly selected, actionable user events. Keep
   analytical alerts and reports as alerts unless a product rule names a recipient and action.
7. Instrument the remaining HR/recruitment/employee-service transitions according to an approved
   event matrix. New modules then use the same publisher and contract.

## Implementation and verification plan

1. Confirm the external-app publishing/security boundary and canonical recipient representation.
2. Define the global DDL, service/repository contract, user APIs, and service-to-service ingestion.
3. Add unit and API tests for schema validation, authorization, recipient isolation, deduplication,
   retries, pagination, read state, invalid targets, and migration compatibility.
4. Build global frontend components and verify the standard shell remains unchanged.
5. Add producer adapters and lifecycle tests for each approved module/event family.
6. Apply migrations only to the explicitly authorized environment; verify data counts, constraints,
   indexes, and rollback boundaries before any production rollout.
7. Run backend/frontend suites and smoke-test each producer against the authenticated global
   center. Do not claim all modules are integrated until each approved lifecycle is tested.

## Outstanding architecture decision

The recommended cross-application mechanism is a durable producer outbox plus an authenticated,
idempotent central ingestion API. This avoids direct writes to the global table and remains reliable
when a separate app or the primary API is temporarily unavailable. Before implementing those
cross-process adapters, confirm whether this is the intended integration boundary or whether all
three separate apps are required to share direct Oracle table access.
