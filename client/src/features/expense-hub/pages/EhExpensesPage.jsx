import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import EhPage from '../components/EhPage.jsx'
import { LevelPill, Money, TypeBubble } from '../components/EhBits.jsx'
import { EhConfirm, ReasonDialog } from '../components/EhDialogs.jsx'
import { expenseTitle, fmtDate, fmtMoney, plural } from '../ehFormat.js'
import { sumSar } from '../ehRules.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { claimsService } from '../services/claimsService.js'

export default function EhExpensesPage() {
  return (
    <EhPage
      title="My expenses"
      subtitle="Expenses that are not on a report yet. Choose some and create a report."
      skeleton="list"
      actions={
        <Link className="btn-primary zrv-hr-btn" to={EH_PATHS.newExpense}>
          <OrvexaIcon name="plus" size={16} /> New expense
        </Link>
      }
    >
      <Unreported />
    </EhPage>
  )
}

function Unreported() {
  const expenses = useResource('expense-hub:unreported', claimsService.unreported, {
    keepPreviousData: true,
  })
  return (
    <ResourceState
      resource={expenses}
      label="your expenses"
      loadingVariant="list"
      empty={
        <EmptyState
          icon="receipt"
          title="No unreported expenses"
          text="Add an expense: upload the receipt and its QR code or text fills in the details for you."
          action={
            <Link className="btn-primary zrv-hr-btn" to={EH_PATHS.newExpense}>
              New expense
            </Link>
          }
        />
      }
    >
      {(items) => <ExpenseList items={items} reload={expenses.reload} />}
    </ResourceState>
  )
}

function ExpenseList({ items, reload }) {
  const navigate = useNavigate()
  const action = useAdminAction()
  const [picked, setPicked] = useState(() => new Set())
  const [dialog, setDialog] = useState(null)
  // An expense that left the list (deleted, reported in another tab) is no longer chosen.
  const chosen = items.filter((expense) => picked.has(expense.expenseId))
  const all = chosen.length === items.length
  const total = fmtMoney(sumSar(chosen.map((expense) => expense.amountSar)))

  const toggle = (id) =>
    setPicked((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const toggleAll = () =>
    setPicked(all ? new Set() : new Set(items.map((expense) => expense.expenseId)))

  const create = async (purpose) => {
    const outcome = await action.run(
      () =>
        claimsService.createReport(
          purpose,
          chosen.map((expense) => expense.expenseId),
        ),
      { success: 'Report created. Check it, then submit it for approval.' },
    )
    if (outcome.status === 'success') navigate(EH_PATHS.report(outcome.value.reportId))
  }
  const remove = async () => {
    const ids = chosen.map((expense) => expense.expenseId)
    const outcome = await action.run(
      () => Promise.all(ids.map((id) => claimsService.deleteExpense(id))),
      { success: ids.length === 1 ? 'Expense deleted.' : `${ids.length} expenses deleted.` },
    )
    setDialog(null)
    if (outcome.status === 'success') setPicked(new Set())
    // Some may be gone even when one failed.
    reload()
  }

  return (
    <section className="zrv-hr-card eh-expenses" aria-label="Unreported expenses">
      <div className="eh-bar" aria-live="polite">
        <label>
          <input
            type="checkbox"
            checked={all}
            ref={(node) => {
              if (node) node.indeterminate = chosen.length > 0 && !all
            }}
            onChange={toggleAll}
          />
          <span>
            {chosen.length ? (
              <>
                <b>{chosen.length} selected</b> · {total}
              </>
            ) : (
              plural(items.length, 'expense')
            )}
          </span>
        </label>
        {chosen.length > 0 && (
          <div className="eh-bar__actions">
            <button
              type="button"
              className="zrv-ir-btn zrv-ir-btn--danger"
              onClick={() => setDialog('delete')}
            >
              <OrvexaIcon name="trash-2" size={16} />
              Delete
            </button>
            <button
              type="button"
              className="zrv-ir-btn zrv-ir-btn--primary"
              onClick={() => setDialog('create')}
            >
              <OrvexaIcon name="file-plus-2" size={16} />
              Create report
            </button>
          </div>
        )}
      </div>
      <ul className="eh-rows">
        {items.map((expense) => {
          const name = expenseTitle(expense)
          return (
            <li
              key={expense.expenseId}
              className={picked.has(expense.expenseId) ? 'eh-is-on' : undefined}
            >
              <input
                type="checkbox"
                checked={picked.has(expense.expenseId)}
                onChange={() => toggle(expense.expenseId)}
                aria-label={`Select ${name}, ${fmtDate(expense.expenseDate)}`}
              />
              <Link className="eh-row" to={EH_PATHS.expense(expense.expenseId)}>
                <TypeBubble icon={expense.typeIcon} />
                <span className="eh-row__what">
                  <b>{name}</b>
                  <small>
                    {[
                      name !== expense.typeName && expense.typeName,
                      fmtDate(expense.expenseDate),
                      expense.description,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <span className="eh-row__facts">
                  <span
                    className={`eh-has${!expense.receiptAttached && expense.receiptRequired ? ' eh-has--no' : ''}`}
                  >
                    <OrvexaIcon
                      name={expense.receiptAttached ? 'paperclip' : 'file-x-2'}
                      size={14}
                    />
                    {expense.receiptAttached ? 'Receipt attached' : 'No receipt'}
                  </span>
                  <LevelPill level={expense.policyLevel} />
                </span>
                <Money
                  amount={expense.amountSar}
                  original={expense.amount}
                  currency={expense.currency}
                />
                <OrvexaIcon name="chevron-right" size={16} className="eh-row__go" />
              </Link>
            </li>
          )
        })}
      </ul>
      {dialog === 'create' && (
        <ReasonDialog
          title={
            chosen.length === 1
              ? 'Create a report with this expense'
              : `Create a report with ${chosen.length} expenses`
          }
          description={`${total} in total. You can review it before you submit it for approval.`}
          label="Business purpose"
          min={3}
          required="Enter the business purpose (at least 3 characters)."
          confirmLabel="Create report"
          action={action}
          onConfirm={create}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'delete' && (
        <EhConfirm
          title={chosen.length === 1 ? 'Delete this expense?' : `Delete ${chosen.length} expenses?`}
          description={`${total} in total. Their receipts are removed too. This cannot be undone.`}
          confirmLabel="Delete"
          danger
          action={action}
          onConfirm={remove}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  )
}
