# Guide 7 — Onboard another form

After Personnel Requisition, most forms need far less work: they **reuse** an existing workflow instead of getting their own. Fill in the [form setup sheet](FORM-SETUP-SHEET.md) with the form owner first. It collects every answer the screens will ask for.

## 1. Decide: reuse, copy or new

| The new form's approval route… | Do this | Example |
|---|---|---|
| …is the **same** as an existing workflow's | **Reuse.** Add the form to that workflow (new version). One route, maintained once. | Transfer Request, Probation Evaluation → *HR standard approval* |
| …is the same **except** for one division or amount | **Reuse with a route.** In Advanced mode, add a route with a condition (for example *Division is IPP BU*) before the default route. | Requisitions above a budget get an extra CFO level |
| …is **different** but similar | **Copy to a new workflow**, then change the copy. The original and its forms are not affected. | A form that needs the department head instead of the supervisor's supervisor |
| …has nothing in common | **New workflow.** | — |

> Rule of thumb: if the form owner says "the same as requisitions", reuse it. Every reused form is one less route to keep correct.

## 2. Register and map the form

Same as for the first form: [Guide 1](01-REGISTER-A-FORM.md), then [Guide 2](02-MAP-FORM-DATA.md).

The fields the workflow uses must exist in the mapping. Give them the **same business role** as in the first form: Requester, Division, Amount and so on. Matching is then automatic.

| Workflow field | Must be mapped from |
|---|---|
| Requester (role *Requester*) | the column holding the requester's employee number |
| Any field used in a condition | a column of the main record or a related record (not a detail line) |
| Any `{{field.…}}` used in the workflow's emails | a column of the same type (a number can feed a text field) |

## 3. Add the form to the workflow (reuse)

1. Open the workflow, select its **published** version, then **New version from this**.
2. In **Form**, choose the new form and select **Add**. Event: Submit (add Resubmit if the form allows it).
3. The designer links matching workflow values by name or business role. Map anything still marked *Not linked*.
4. **Save draft.** The checks refuse:
   - a form/event/scope already served by another published workflow;
   - a workflow field the form cannot supply;
   - a field type the form cannot supply.
5. In **Test and publish**, simulate a recent record **of the new form**. Also simulate one record of the old form, to confirm nothing changed for it.
6. Fix errors shown in **Checks**, then **Publish** when ready. The old form's running requests keep the version they started with.

## 4. Emails

Templates are shared too. A template that uses only general values, such as *Form name* and *Request reference*, works for every form.

A template that uses `{{field.…}}` values works only in workflows that have those fields; the checks tell you when one doesn't. If the new form needs different wording, create a new template and choose it in **Emails** of a **copied** workflow. Templates are chosen per workflow, not per form.

## 5. Go live (after integration, E1+)

Publishing does not change how the form is approved today. Once the form's development team has integrated it with V2:
1. On the form's page, select **Go live**.
2. Confirm that **no other engine** handles this form and event: not Workflow Manager V1, and not the legacy hard-coded flow.

## Checklist

- [ ] Setup sheet signed off by the form owner.
- [ ] Form registered; mapping published (by a second person).
- [ ] Workflow version with the new form submitted, reviewed and published.
- [ ] Simulation of the new form: route and people as expected, no blocking problems.
- [ ] Simulation of an existing form: unchanged.
- [ ] Emails previewed for the new form.
- [ ] (E1+) Form integrated, *Go live* confirmed.
