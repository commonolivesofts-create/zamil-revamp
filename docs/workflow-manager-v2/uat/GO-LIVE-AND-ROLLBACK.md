# Go-live and rollback — Workflow Manager V2

V2 goes live **one form at a time**. Nothing changes for a form until its team has integrated it and an administrator has switched it on. Publishing workflows, templates and mappings never changes how a form is approved.

## 1. One-time platform release (per environment)

| Step | TEST (done) | PROD (needs separate approval) |
|---|---|---|
| Configuration schema `docs/db/migrations/2026-11-25-wf2-configuration-schema/` | Applied 2026-11-25 | Run 00-precheck → 01-migration → 03-verify |
| Runtime schema `docs/db/migrations/2026-11-26-wf2-runtime-schema/` | Applied and rollback-tested 2026-11-26 | Same, **after** the configuration schema |
| RBAC catalogue: `rbac-register --module=WORKFLOW_MANAGER_V2` (interactive terminal) | **To do** (preview, then `--apply --fingerprint=…`) | Same |
| Role grants (guide README) | To do | To do |
| Client feature switch `VITE_FEATURE_WORKFLOW_MANAGER_V2=true` and rebuild | Local only | When the first form goes live |
| SMTP enabled (TEST: test-mailbox redirection) | Enabled locally | Real delivery, no redirection |
| Schedule `npm run wf2:sla-sweep` (hourly) | Optional | Recommended |

## 2. Per-form go-live checklist

- [ ] [Form setup sheet](../guides/FORM-SETUP-SHEET.md) signed by the form owner.
- [ ] Mapping and workflow published; **simulation** checked for real records of each organization.
- [ ] Every approver on the route has an **active application account** and a correct **email** in the employee master. TEST found two issues: 1190 has no account, and 1653's email belongs to someone else.
- [ ] Email templates published and chosen; a test message received.
- [ ] Form team integrated: handler registered (`applyStatus` maps the form's statuses), and submit calls `isLive`, then `submit`, then `sendQueued`; timeline shown on the form page ([Guide 8](../guides/08-FORM-INTEGRATION.md)).
- [ ] **Single engine.** The form's legacy approval code (for Personnel Requisition: the hard-coded REQF route and its `XXPHP_WORKFLOW` entries) is bypassed when `isLive` is true. The form is not configured in Workflow Manager V1.
- [ ] UAT Part B passed on TEST and signed off.
- [ ] **Requests already in the legacy flow** (in process when V2 goes live) are finished in the legacy flow. V2 only takes new submissions. List them before go-live.
- [ ] Go-live approved by the application owner. Switch on with **Go live** on the form page; the confirmation is recorded.

**Verify after go-live:**
- the first submission appears in *Monitoring* with the right first approver;
- the email is received;
- the form status is *Inprocess*;
- *Runtime problems* is empty.

## 3. Rollback

| Situation | Action | Effect |
|---|---|---|
| A form misbehaves after go-live | Form page → **switch off** (disable runtime) | `isLive` turns false, so **new** submissions use the form's previous flow again. Requests already running in V2 continue, and their approvers finish them in V2. If they must stop, cancel them (administrator) with a reason. |
| A workflow version is wrong | Publish a corrected version (maker and checker). Retire the faulty one if needed. | New requests use the new version. Running requests keep their pinned version; cancel and resubmit them if necessary. |
| Emails are wrong | Publish a corrected template version; cancel unsent emails on *Emails and reminders*. | Running requests keep their pinned template version. |
| Remove V2 completely (environment) | 1. Switch off every form. 2. Export *Monitoring* (CSV) for the record. 3. Run `02-rollback.sql` of the **runtime** schema, then of the **configuration** schema. 4. Remove the RBAC grants. 5. Rebuild the client without the feature switch. | All V2 data is removed. V1 and all business tables are untouched (V2 never writes them). The forms' own statuses keep their last values. |

V2 never modifies V1 (`XX_ZRV_WF_*`) or business tables directly. The only business change is the status the form's own handler writes.
