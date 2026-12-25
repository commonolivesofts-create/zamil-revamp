# ExpenseHub BI Publisher reports (D-44)

One SQL data model per report, in `server/fusion-reports/expense-hub` (diagnostic queries in `discovery/`). Each file's header comment gives its catalog path, data source, parameters and contract, plus the `EDIT` and `[VERIFY]` points. The CSV columns must match `server/src/modules/expense-hub/integrations/fusion/contracts.js` exactly.

| File | Interface |
|---|---|
| `EH_HCM_EMPLOYEES.sql` | INT-01/02/03 |
| `EH_AP_EMPLOYEE_PAYEES.sql` | INT-07 |
| `EH_GL_SEGMENT_VALUES.sql` | INT-04 |
| `EH_HCM_BUSINESS_TRIPS.sql` | INT-05a: every field of the business leave request; the destination field is chosen with the option `TRIP_DESTINATION_FIELD` (D-46) |
| `EH_PAY_QUICK_PAYS.sql` | INT-05b |
| `EH_AP_INVOICE_PAYMENTS.sql` | INT-09 |
| `EH_GL_DAILY_RATES.sql` | INT-06 |

There is no grade-limit report: D-45 removed grade limits and per diem (allowances are calculated in Quick Pay).

- **Setup guide for the Fusion admin:** [BIP-SETUP.html](../../BIP-SETUP.html), generated from `guide.template.html` and these files by `npm run fusion:bip-guide`. Edit the sources, then regenerate.
- **Upload them to the pod:** `npm run fusion:bip-deploy -- --hub=expense-hub [REPORT ...]` lists what it would do; `--apply` uploads, with the account in `EXPENSE_HUB_FUSION_BI_USER` / `EXPENSE_HUB_FUSION_BI_PASSWORD`. `--hub=training-hub` does the same for the Training Hub (`TRAINING_HUB_FUSION_BI_*`).
- **Check the reports in the pod (read-only):** `npm run fusion:expense-hub-bip-check -- [REPORT ...] [--invoice-ids=1,2] [--show-fields]`. It prints counts, column names and contract problems only. The one exception is `--show-fields`, which adds up to 3 sample values per leave-request field so the destination field can be found.

Commands are run from `server/`.
