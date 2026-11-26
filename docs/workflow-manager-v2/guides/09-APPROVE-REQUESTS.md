# Guide 9 — Approve requests (for approvers and requesters)

**Status:** live on TEST (slice E2). It covers forms that run on V2, meaning their team integrated them and an administrator switched them on. **Permission:** `WORKLIST:VIEW` (give it to everyone who approves or submits).

Open **Workflow Manager V2 → My approvals**.

| List | Shows |
|---|---|
| **My approvals** | Requests waiting for **your** decision, oldest first, with their due date. Overdue ones are marked. |
| **My requests** | Requests you submitted and where each one is now. |
| **For my information** | Requests shared with you for information (FYI). You don't need to act. |
| **Decided by me** | Your past decisions. |

## Decide

Open a request. You see:
- its values;
- every approval level, with who must act and what already happened;
- the full history.

**Open the form** takes you to the record itself.

If the request is waiting for you, the **Your decision** panel offers the actions your workflow allows at this level:
- **Approve.** When everyone the level needs has approved (one person, everyone, or a set number), the next level starts. After the last level, the request is approved and the form is set to *Approved*.
- **Reject** (a comment is usually required). The request ends as rejected, and the form is set to *Rejected*. The requester can correct it and **resubmit** it if the form allows; that starts a new cycle.
- **Return for correction** (only where the workflow allows it). The request goes back to the requester.

Your name, the time and your comment are recorded and shown to everyone involved.

## What V2 protects

- **Only the person holding the task can decide.** Someone else, an old link, or a second browser tab where it was already decided gets a clear message, and nothing changes.
- **Decisions on one request are handled one at a time.** Two approvers on the same "everyone must approve" level cannot overwrite each other.
- **No decision while information has been requested** from someone. That feature comes in E4.
- **If the form cannot store the result,** for example because its record is locked, **nothing is saved**. You see a message and can simply try again. Administrators also see the problem under *Runtime problems*.
- **People were fixed when the request was submitted.** If someone changes job later, the request still goes to the people resolved then. Reassigning and forwarding come in E3.

## Who can open a request

- the requester and whoever submitted it;
- everyone who held a task on it;
- FYI recipients;
- holders of `MONITOR:VIEW`.

Anyone else is told the request does not exist.
