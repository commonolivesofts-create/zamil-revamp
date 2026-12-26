import { useState } from 'react'
import {
  DialogActions,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { expenseTitle, fmtDate, plural } from '../ehFormat.js'
import { claimsService } from '../services/claimsService.js'
import { EhDialog } from './EhDialogs.jsx'
import { Money } from './EhBits.jsx'

/** Chooses unreported expenses to add to a draft report. `action`: a useAdminAction(). */
export default function AddExpensesDialog({ action, onAdd, onClose }) {
  const [picked, setPicked] = useState(() => new Set())
  const expenses = useResource('expense-hub:unreported', claimsService.unreported)
  const toggle = (id) =>
    setPicked((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  return (
    <EhDialog
      title="Add expenses"
      description="Choose unreported expenses to add to this draft."
      busy={action.pending}
      onClose={onClose}
    >
      <ResourceState
        resource={expenses}
        label="your unreported expenses"
        loadingVariant="inline"
        empty="You have no unreported expenses."
      >
        {(items) => (
          <ul className="eh-picks">
            {items.map((expense) => (
              <li key={expense.expenseId}>
                <label>
                  <input
                    type="checkbox"
                    checked={picked.has(expense.expenseId)}
                    onChange={() => toggle(expense.expenseId)}
                  />
                  <span>
                    <b>{expenseTitle(expense)}</b>
                    <small>
                      {expense.typeName} · {fmtDate(expense.expenseDate)}
                    </small>
                  </span>
                  <Money
                    amount={expense.amountSar}
                    original={expense.amount}
                    currency={expense.currency}
                  />
                </label>
              </li>
            ))}
          </ul>
        )}
      </ResourceState>
      <DialogActions
        onCancel={onClose}
        pending={action.pending}
        pendingLabel="Adding…"
        confirmLabel={picked.size ? `Add ${plural(picked.size, 'expense')}` : 'Add expenses'}
        confirmDisabled={!picked.size}
        onConfirm={() => onAdd([...picked])}
      />
    </EhDialog>
  )
}
