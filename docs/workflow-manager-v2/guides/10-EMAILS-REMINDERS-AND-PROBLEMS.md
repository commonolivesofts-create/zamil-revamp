# Guide 10 — Monitoring, emails, reminders and runtime problems (administrators)

**Status:** live on TEST (slice E5). **Permission:** `RECOVERY:MANAGE`.

## Monitoring (`MONITOR:VIEW`)

**Workflow Manager V2 → Monitoring** shows every request of every form that runs on V2.

- **At the top:**
  - requests in approval (and returned for correction);
  - overdue tasks;
  - requests waiting for information;
  - approved, rejected and cancelled requests;
  - failed emails and open problems, each opening its page.
- **The list:** each request with its status, current level, **who it waits for**, the next due time (overdue ones in red) and whether it waits for information. Filter by status, form or *Overdue only*, or search a reference, requester name or employee number. Open a request to see its full history; monitors may open any request.
- **Export CSV** (`MONITOR:EXPORT`): the filtered list as a spreadsheet file, at most 5,000 rows. Arabic names are kept, and cells that a spreadsheet would treat as formulas are made safe.

## How workflow emails work

1. **Chosen per workflow.** In the workflow designer's **Emails** step, a published template is chosen for each event ([Guide 4](04-EMAILS-AND-APPROVERS.md)). An event without a template sends nothing; people still see their tasks under *My approvals*.
2. **Locked at submission.** When a request is submitted, it keeps the template versions published at that moment. Publishing a new template version later affects only new requests.
3. **Written together with the step, sent right after it.** Each step (submission, decision, forward, question, answer, reminder) writes its emails in the same transaction:
   - one email per recipient address;
   - rendered with the request's real values (reference, requester, level, comment, question and answer, detail lines, links);
   - sent immediately after the step has been saved.
4. **A mail problem never undoes a step.** If the mail server is down, the approval still stands. The email stays *Failed* until someone retries it, and the step is never repeated.
5. **No duplicates.** The same step never queues the same email twice, and a retry sends only that one email.
6. **TEST safety.** On TEST every message goes to the approved test mailbox, marked **[TEST]**. Real people are never emailed from TEST.

| Event | Typical recipients |
|---|---|
| Submitted | The requester |
| Task assigned | The new task holders: approvers, substitutes, or the person a task was forwarded to |
| FYI | The FYI recipients of the level that started |
| Information requested / provided | The person asked / the approver who asked |
| Forwarded or reassigned | The new holder (if no template, *Task assigned* is used) |
| Reminder | The task holder |
| Escalation | The escalation person (and the holder) |
| Approved / Rejected / Returned | The requester, and optionally earlier approvers |

People without an email address in the employee master are skipped.

> **Data to fix before go-live.** On TEST, MAHMOOD, MOHAMMAD (1653) has the address `bilal.tariq@…` in the employee master, so his task emails would reach another person. Check approvers' addresses in the employee master before a form goes live.

## Emails and reminders page

**Workflow Manager V2 → Emails and reminders** shows the counts (*Waiting*, *Failed*, *Sent*, *Cancelled*) and the list of emails, failed ones first.

| Button | Does |
|---|---|
| **Retry** (one email) | Sends it again. |
| **Cancel** (one email) | It will not be sent. |
| **Send waiting e-mails** | Sends everything still waiting, for example after the mail server was down or a form forgot to send after saving. |
| **Run reminders and escalations now** | See below. |

## Reminders and escalation

The time limits come from **Rules** in the workflow designer ([Guide 3](03-DESIGN-A-WORKFLOW.md)): *due after*, *remind every*, *escalate after* and *escalate to*.

When the reminders and escalations run:
- **Reminders:** a task whose reminder time has passed sends the **Reminder** email to its holder. The next reminder is scheduled *remind every* hours later.
- **Escalation:** a task past *escalate after* sends the **Escalation** email to the escalation person, once. **Escalation only informs.** It never approves, rejects or moves the task; an administrator may **Reassign** it ([Guide 9](09-APPROVE-REQUESTS.md)).
- **Paused requests:** tasks whose request is waiting for requested information are not reminded or escalated.
- **Safe to repeat.** Running it twice, or at the same moment from two places, never reminds twice.

Run it with the button above, or schedule the same work on the server, for example every hour with Windows Task Scheduler or cron:

```
cd server
npm run wf2:sla-sweep
```

The script prints counts only. Its exit codes:
- `0`: everything worked;
- `2`: some emails failed or some tasks had problems (see the page);
- `1`: the run itself failed.

## Runtime problems

**Workflow Manager V2 → Runtime problems** lists what V2 could not do: a submission it could not route, or a final status the form could not store. Each row says what to fix.

After fixing the cause, select **Resolved** (or **Dismiss** when nothing needs doing, such as a test). Add a note if useful; who and when are recorded. The user then submits again.
