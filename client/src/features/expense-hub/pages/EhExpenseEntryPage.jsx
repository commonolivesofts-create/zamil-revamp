import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker, useNavigate, useParams } from 'react-router'
import { toast } from '@/components/feedback/toastStore.js'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { useSettled } from '@/features/hr/recruitment/shared/useSettled.js'
import { RecruitmentShell } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import {
  HrField,
  RadioCards,
} from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import EhPage from '../components/EhPage.jsx'
import { EhNote, LevelPill } from '../components/EhBits.jsx'
import { EhConfirm } from '../components/EhDialogs.jsx'
import { useExpenseHub } from '../ExpenseHubContext.js'
import {
  CONTACT_LABEL,
  EH_BREADCRUMB,
  fmtDate,
  fmtMoney,
  plural,
  riyadhDate,
  trimRate,
} from '../ehFormat.js'
import { typeIcon } from '../ehRules.js'
import {
  FIELD_MAX,
  emptyForm,
  formFromExpense,
  missingFields,
  prefillFromReceipt,
  receiptFromExpense,
  receiptFromUpload,
  toExpenseInput,
} from '../expenseForm.js'
import { EH_PATHS } from '../expenseHubPaths.js'
import { claimsService } from '../services/claimsService.js'
import { referenceService } from '../services/referenceService.js'
import PolicyPanel from './entry/PolicyPanel.jsx'
import ReceiptPane from './entry/ReceiptPane.jsx'

const SECTIONS = ['eh-entry-receipt', 'eh-entry-type', 'eh-entry-details']
const NO_ERRORS = Object.freeze({})

export default function EhExpenseEntryPage() {
  const { expenseId } = useParams()
  return (
    <EhPage title={expenseId ? 'Expense' : 'New expense'} skeleton="form" bare>
      {expenseId ? (
        <SavedExpense key={expenseId} expenseId={expenseId} />
      ) : (
        <Editor expense={null} />
      )}
    </EhPage>
  )
}

function SavedExpense({ expenseId }) {
  const valid = Number.isSafeInteger(Number(expenseId)) && Number(expenseId) > 0
  const expense = useResource(valid ? `expense-hub:expense:${expenseId}` : null, (signal) =>
    claimsService.expense(expenseId, signal),
  )
  const navigate = useNavigate()
  const missing = (
    <EmptyState
      kind="missing"
      title="Expense not found"
      text="It may have been deleted, or it belongs to someone else."
      action={
        <button type="button" className="btn-secondary" onClick={() => navigate(EH_PATHS.expenses)}>
          Back to My expenses
        </button>
      }
    />
  )
  if (!valid) return missing
  return (
    <ResourceState
      resource={expense}
      label="the expense"
      loadingVariant="form"
      notFound={missing}
      empty={missing}
    >
      {/* A new version (saved elsewhere, reloaded) starts the form again. */}
      {(data) => <Editor key={data.version} expense={data} />}
    </ResourceState>
  )
}

/** Asks before leaving with unsaved changes (links, Back and closing the tab). */
function useLeaveGuard(dirty) {
  const leaving = useRef(false)
  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }) =>
        dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname,
      [dirty],
    ),
  )
  useEffect(() => {
    if (!dirty) return undefined
    const warn = (event) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const release = useCallback(() => {
    leaving.current = true
  }, [])
  return { blocker, release }
}

function Editor({ expense }) {
  const navigate = useNavigate()
  const { me } = useExpenseHub()
  const action = useAdminAction()
  const upload = useAdminAction()

  // Independent lists: they load side by side and each field waits only for its own.
  const types = useResource('expense-hub:expense-types', referenceService.expenseTypes)
  const currencies = useResource('expense-hub:currencies', referenceService.currencies)
  const trips = useResource('expense-hub:my-trips', referenceService.myTrips)
  const quickPays = useResource('expense-hub:my-quick-pays', referenceService.myQuickPays)
  const costCenters = useResource('expense-hub:cost-centers', referenceService.costCenters)

  const [start, setStart] = useState(() => ({
    values: expense ? formFromExpense(expense) : emptyForm(),
    receiptId: expense?.receipt?.receiptId ?? null,
  }))
  const [values, setValues] = useState(start.values)
  const [receipt, setReceipt] = useState(() => (expense ? receiptFromExpense(expense) : null))
  const [prefilled, setPrefilled] = useState([])
  const [touched, setTouched] = useState(false)
  const [serverErrors, setServerErrors] = useState(NO_ERRORS)
  const [focusError, setFocusError] = useState(0)
  const [step, setStep] = useState(0)
  const [confirming, setConfirming] = useState(false)

  // On a submitted report an expense can only be read.
  const readOnly = expense?.editMode === 'NONE'
  // An approver asked a question: receipts and texts may change, the amount, type and date not.
  const limited = expense?.editMode === 'LIMITED'
  const backTo = expense?.reportId ? EH_PATHS.report(expense.reportId) : EH_PATHS.expenses

  // Reading a receipt takes seconds: what the user types meanwhile must not be overwritten.
  const latest = useRef(values)
  useEffect(() => {
    latest.current = values
  }, [values])

  const receiptId = receipt?.receiptId ?? null
  const dirty =
    !readOnly &&
    (receiptId !== start.receiptId || JSON.stringify(values) !== JSON.stringify(start.values))
  const { blocker, release } = useLeaveGuard(dirty)

  const type = types.data?.find((item) => item.typeId === values.typeId)
  const category = type?.category
  const { input, issues } = toExpenseInput(values, category, receiptId)
  const key = input ? JSON.stringify(input) : null
  const settledKey = useSettled(key, 350)
  const checks = useResource(
    settledKey && `expense-hub:check:${expense?.expenseId ?? ''}:${settledKey}`,
    (signal) => claimsService.evaluate(JSON.parse(settledKey), expense?.expenseId ?? null, signal),
    { keepPreviousData: true },
  )
  const ev = input && checks.status === 'ready' ? checks.data : undefined
  const checking =
    Boolean(input) && (key !== settledKey || checks.refreshing || checks.status === 'loading')
  const liveErrors = useMemo(
    () =>
      checks.error?.code === 'VALIDATION'
        ? Object.fromEntries(checks.error.details.map(({ field, message }) => [field, message]))
        : NO_ERRORS,
    [checks.error],
  )
  const required = touched ? missingFields(values, type) : NO_ERRORS
  const errorOf = (field) =>
    serverErrors[field] || issues[field] || required[field] || liveErrors[field] || ''

  const set = (field, value) => {
    setValues((current) => ({ ...current, [field]: value }))
    setPrefilled((current) =>
      current.includes(field) ? current.filter((f) => f !== field) : current,
    )
    setServerErrors((current) => (current[field] ? { ...current, [field]: undefined } : current))
  }
  const field = (name) => ({
    id: `eh-${name}`,
    value: values[name],
    onChange: (event) => set(name, event.target.value),
    className: `ux-input zrv-hr-input${prefilled.includes(name) ? ' eh-is-prefilled' : ''}`,
  })
  const choice = (name) => ({
    ...field(name),
    className: 'ux-select zrv-hr-input',
  })
  const fromReceipt = (name, hint) =>
    prefilled.includes(name) ? 'Filled in from the receipt. Check it.' : hint

  const onFile = async (file) => {
    const outcome = await upload.run(() => claimsService.uploadReceipt(file))
    if (outcome.status !== 'success') return
    const result = outcome.value
    setReceipt(receiptFromUpload(result))
    const { values: found, filled } = prefillFromReceipt(latest.current, result)
    // The amount and date were submitted already: the receipt is only attached.
    if (limited) {
      toast.success('Receipt attached. Save the expense to keep it.', { title: 'Receipt read' })
      return
    }
    setValues((current) => ({ ...current, ...found }))
    setPrefilled(filled)
    if (result.qr.valid)
      toast.success('Filled in from the ZATCA QR code.', { title: 'Receipt read' })
    else if (filled.length)
      toast.info('Filled in from the text of the receipt. Check the marked fields.', {
        title: 'Receipt read',
      })
  }

  const save = async (another) => {
    setTouched(true)
    if (Object.keys(missingFields(values, type)).length || !input) {
      setFocusError((count) => count + 1)
      return
    }
    if (ev?.level === 'BLOCK') {
      toast.error('Fix the blocked policy checks first.', { title: 'Not saved' })
      return
    }
    const outcome = await action.run(
      () =>
        expense
          ? claimsService.updateExpense(expense.expenseId, input, expense.version)
          : claimsService.createExpense(input),
      { success: expense ? 'Expense updated.' : 'Expense saved.' },
    )
    if (outcome.status === 'success') {
      if (!another) {
        release()
        navigate(backTo)
        return
      }
      const next = { ...emptyForm(), typeId: values.typeId, tripId: values.tripId }
      setStart({ values: next, receiptId: null })
      setValues(next)
      setReceipt(null)
      setPrefilled([])
      setTouched(false)
      goTo(0)
      return
    }
    if (outcome.error?.code === 'VALIDATION') {
      setServerErrors(
        Object.fromEntries(outcome.error.details.map((item) => [item.field, item.message])),
      )
      setFocusError((count) => count + 1)
    } else if (outcome.error?.code === 'POLICY_BLOCK') checks.reload()
  }

  const remove = async () => {
    const outcome = await action.run(() => claimsService.deleteExpense(expense.expenseId), {
      success: 'Expense deleted.',
    })
    if (outcome.status === 'success') {
      release()
      navigate(EH_PATHS.expenses)
    } else setConfirming(false)
  }

  const goTo = (index) => {
    setStep(index)
    document
      .getElementById(SECTIONS[index])
      ?.scrollIntoView({ block: index ? 'start' : 'center', behavior: 'smooth' })
  }

  const filledIn =
    Boolean(type) && !Object.keys(missingFields(values, type)).length && Boolean(input)
  const done = [Boolean(receipt), Boolean(type), filledIn]
  const warnings = ev?.results.filter((result) => result.level === 'WARN').length ?? 0
  const defaultCostCenter = ev?.segments.find((segment) => segment.segment === 'COST_CENTER')
  const trip = trips.data?.find((item) => String(item.tripId) === values.tripId)
  const showJustification =
    type?.justificationReq ||
    Boolean(values.justification) ||
    ev?.results.some((result) => result.rule === 'LIMIT' && result.level !== 'PASS')
  const missingSetup = me.prerequisites.checks.filter((check) => !check.ok)
  const busy = action.pending || upload.pending
  const title = expense ? 'Edit expense' : 'New expense'

  return (
    <>
      <RecruitmentShell
        current="eh-expense"
        title={readOnly ? 'Expense' : title}
        subtitle="Start with the receipt: it fills in the merchant, date and amount. The policy checks update as you type."
        breadcrumb={EH_BREADCRUMB}
        flow={false}
        compact
        singlePage
        approval={false}
        locked={readOnly}
        pending={action.pending}
        pendingMessage="Saving the expense"
        focusError={focusError}
        tools={[
          {
            icon: 'arrow-left',
            label: expense?.reportId ? 'Back to the report' : 'My expenses',
            onClick: () => navigate(backTo),
          },
          {
            icon: 'trash-2',
            label: 'Delete expense',
            visible: Boolean(expense) && expense.reportId === null,
            onClick: () => setConfirming(true),
          },
        ]}
        primary={
          readOnly
            ? null
            : { icon: 'check', label: 'Save expense', onClick: () => save(false), disabled: busy }
        }
        secondaryAction={
          expense
            ? null
            : {
                icon: 'copy-plus',
                label: 'Save and add another',
                onClick: () => save(true),
                disabled: busy,
              }
        }
        banner={
          readOnly || limited || missingSetup.length > 0 ? (
            <div className="eh-banners">
              {readOnly && (
                <EhNote icon="lock">
                  <p>
                    This expense is on a submitted report, so it cannot be changed. Withdraw the
                    report to edit it.
                  </p>
                </EhNote>
              )}
              {limited && (
                <EhNote icon="message-circle-question" tone="warn">
                  <p>
                    An approver asked you a question about this report. You can add the receipt and
                    change the texts; the amount, type and date stay as submitted.
                  </p>
                </EhNote>
              )}
              {!readOnly && !limited && missingSetup.length > 0 && (
                <EhNote
                  icon="shield-alert"
                  tone="warn"
                  title="You can prepare expenses now, but you cannot submit them yet"
                >
                  <ul>
                    {missingSetup.map((check) => (
                      <li key={check.code}>
                        {check.message}
                        {check.contact && ` ${CONTACT_LABEL[check.contact]}.`}
                      </li>
                    ))}
                  </ul>
                </EhNote>
              )}
            </div>
          ) : null
        }
        steps={[
          ['Receipt', receipt ? 'Attached' : 'Photo or PDF'],
          ['Expense type', type?.name ?? 'Choose one'],
          ['Details', filledIn ? 'Complete' : 'Date, amount and purpose'],
        ]}
        step={step}
        onStep={goTo}
        doneSteps={done}
        side={
          <PolicyPanel
            evaluation={ev}
            checking={checking}
            failed={checks.status === 'error' && checks.error?.code !== 'VALIDATION'}
            onRetry={checks.reload}
            hasType={Boolean(type)}
            currency={values.currency}
            amount={issues.amount ? '' : values.amount}
            facts={[
              ['Date', values.expenseDate && fmtDate(values.expenseDate)],
              ['Receipt', receipt ? 'Attached' : 'Not attached'],
              ['Cost centre', values.costCenter || defaultCostCenter?.value],
              ['Business trip', trip?.destination ?? 'None'],
            ]}
          />
        }
      >
        <section id={SECTIONS[0]} className="eh-section" aria-labelledby="eh-h-receipt">
          <h2 id="eh-h-receipt">Receipt</h2>
          <ReceiptPane
            receipt={receipt}
            uploading={upload.pending}
            readOnly={readOnly}
            onFile={onFile}
            onRemove={() => {
              setReceipt(null)
              setPrefilled([])
            }}
          />
        </section>

        <section id={SECTIONS[1]} className="eh-section eh-types">
          <ResourceState resource={types} label="the expense types" loadingVariant="inline">
            {(items) => (
              <RadioCards
                name="eh-type"
                label="Expense type"
                variant="compact"
                value={values.typeId}
                error={errorOf('typeId')}
                onChange={(value) => set('typeId', Number(value))}
                options={(limited
                  ? items.filter((item) => item.typeId === values.typeId)
                  : items
                ).map((item) => ({
                  value: item.typeId,
                  title: item.name,
                  icon: typeIcon(item.icon),
                }))}
              />
            )}
          </ResourceState>
        </section>

        <section id={SECTIONS[2]} className="eh-section" aria-labelledby="eh-h-details">
          <h2 id="eh-h-details">Details</h2>
          {!type ? (
            <p className="eh-quiet">Choose an expense type to fill in the details.</p>
          ) : (
            <div className="zrv-hr-grid eh-fields">
              <HrField
                id="eh-expenseDate"
                label="Date"
                required
                error={errorOf('expenseDate')}
                hint={fromReceipt('expenseDate')}
              >
                <input
                  {...field('expenseDate')}
                  type="date"
                  max={riyadhDate()}
                  readOnly={limited}
                />
              </HrField>
              {category === 'STANDARD' ? (
                <>
                  <HrField
                    id="eh-amount"
                    label="Amount"
                    required
                    error={errorOf('amount')}
                    hint={fromReceipt(
                      'amount',
                      values.currency !== 'SAR' && ev?.amountSar && ev.fxRateDate
                        ? `About ${fmtMoney(ev.amountSar)} at ${Number(ev.fxRate)} (Oracle Fusion rate of ${fmtDate(ev.fxRateDate)})`
                        : 'As printed on the receipt, VAT included',
                    )}
                  >
                    <input
                      {...field('amount')}
                      onChange={(event) => set('amount', event.target.value.replace(/,/g, ''))}
                      inputMode="decimal"
                      placeholder="0.00"
                      readOnly={limited}
                    />
                  </HrField>
                  <HrField id="eh-currency" label="Currency" required error={errorOf('currency')}>
                    <select {...choice('currency')} disabled={readOnly || limited}>
                      {[...new Set([...(currencies.data ?? ['SAR']), values.currency])].map(
                        (code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ),
                      )}
                    </select>
                  </HrField>
                  <HrField
                    id="eh-merchant"
                    label="Merchant"
                    required
                    wide
                    lengthUnit="characters"
                    error={errorOf('merchant')}
                    hint={fromReceipt('merchant')}
                  >
                    <input
                      {...field('merchant')}
                      maxLength={FIELD_MAX.merchant}
                      autoComplete="off"
                    />
                  </HrField>
                </>
              ) : (
                <HrField
                  id="eh-quantity"
                  label="Distance in km"
                  required
                  error={errorOf('quantity')}
                  hint={
                    ev?.quantity && ev.unitRateSar && ev.amountSar
                      ? `${ev.quantity} km × ${fmtMoney(trimRate(ev.unitRateSar))} = ${fmtMoney(ev.amountSar)}`
                      : type.unitRateSar
                        ? `Paid at ${fmtMoney(trimRate(type.unitRateSar))} per km`
                        : undefined
                  }
                >
                  <input {...field('quantity')} inputMode="decimal" readOnly={limited} />
                </HrField>
              )}
              <HrField
                id="eh-description"
                label="Business purpose"
                required
                wide
                lengthUnit="characters"
                error={errorOf('description')}
              >
                <input
                  {...field('description')}
                  maxLength={FIELD_MAX.description}
                  placeholder="For example: lunch with a client about the Q4 order"
                />
              </HrField>
              {type.attendeesReq && (
                <HrField
                  id="eh-attendees"
                  label="Attendees"
                  required
                  wide
                  lengthUnit="characters"
                  error={errorOf('attendees')}
                  hint="Names and companies of everyone at the meal or event"
                >
                  <input {...field('attendees')} maxLength={FIELD_MAX.attendees} />
                </HrField>
              )}
              {showJustification && (
                <HrField
                  id="eh-justification"
                  label={type.justificationReq ? 'Justification' : 'Justification (recommended)'}
                  required={type.justificationReq}
                  wide
                  lengthUnit="characters"
                  error={errorOf('justification')}
                >
                  <textarea
                    {...field('justification')}
                    className="ux-textarea zrv-hr-input"
                    rows={3}
                    maxLength={FIELD_MAX.justification}
                  />
                </HrField>
              )}
              <HrField
                id="eh-costCenter"
                label="Cost centre"
                error={errorOf('costCenter')}
                hint="Change it only when the expense belongs to another cost centre"
              >
                <select
                  {...choice('costCenter')}
                  aria-busy={costCenters.status === 'loading' || undefined}
                >
                  <option value="">
                    {defaultCostCenter && !values.costCenter
                      ? `Your default: ${[defaultCostCenter.value, defaultCostCenter.description].filter(Boolean).join(' · ')}`
                      : 'Your default from Oracle HCM'}
                  </option>
                  {(costCenters.data ?? []).map((item) => (
                    <option key={item.value} value={item.value}>
                      {[item.value, item.description].filter(Boolean).join(' · ')}
                    </option>
                  ))}
                  {values.costCenter &&
                    !costCenters.data?.some((item) => item.value === values.costCenter) && (
                      <option value={values.costCenter}>{values.costCenter}</option>
                    )}
                </select>
              </HrField>
              <HrField
                id="eh-tripId"
                label="Business trip"
                error={errorOf('tripId')}
                hint={
                  trips.data && !trips.data.length
                    ? 'You have no approved business trips in Oracle HCM'
                    : undefined
                }
              >
                <select {...choice('tripId')} disabled={readOnly || !trips.data?.length}>
                  <option value="">None</option>
                  {(trips.data ?? []).map((item) => (
                    <option key={item.tripId} value={item.tripId}>
                      {`${item.destination ?? 'Business trip'} · ${fmtDate(item.startDate)} to ${fmtDate(item.endDate)} · ${plural(item.days, 'day')}`}
                    </option>
                  ))}
                </select>
              </HrField>
              {quickPays.data?.length > 0 && (
                <HrField
                  id="eh-quickPayId"
                  label="Quick Pay reference"
                  error={errorOf('quickPayId')}
                  hint="The Quick Pay this expense relates to, if any"
                >
                  <select {...choice('quickPayId')}>
                    <option value="">None</option>
                    {quickPays.data.map((item) => (
                      <option key={item.quickPayId} value={item.quickPayId}>
                        {`${item.elementName} · ${fmtMoney(item.amountSar)} · ${fmtDate(item.effectiveDate)}`}
                      </option>
                    ))}
                  </select>
                </HrField>
              )}
              {category === 'STANDARD' && type.vatEligible && ev?.vatRecovery && (
                <label className="eh-switch">
                  <input
                    type="checkbox"
                    checked={values.taxInvoice}
                    onChange={(event) => set('taxInvoice', event.target.checked)}
                  />
                  <span>
                    <b>Tax invoice</b>
                    <small>
                      VAT is recoverable only from a receipt with a valid ZATCA QR code.
                    </small>
                  </span>
                </label>
              )}
            </div>
          )}
        </section>
      </RecruitmentShell>

      {/* Outside the form card, which clips its overflow and so would stop the bar from sticking. */}
      {!readOnly && (
        <div className="eh-savebar">
          <span aria-live="polite">
            <b>{ev?.amountSar ? fmtMoney(ev.amountSar) : 'No amount yet'}</b>
            {ev &&
              (ev.level === 'WARN' ? (
                <small>{plural(warnings, 'warning')}</small>
              ) : (
                <LevelPill level={ev.level} />
              ))}
          </span>
          <button
            type="button"
            className="btn-primary zrv-hr-btn"
            onClick={() => save(false)}
            disabled={busy}
          >
            <OrvexaIcon name="check" size={16} />
            Save expense
          </button>
        </div>
      )}

      {confirming && (
        <EhConfirm
          title="Delete this expense?"
          description="The expense and its receipt are removed. This cannot be undone."
          confirmLabel="Delete"
          danger
          action={action}
          onConfirm={remove}
          onClose={() => setConfirming(false)}
        />
      )}
      {blocker.state === 'blocked' && (
        <EhConfirm
          title="Leave without saving?"
          description="Your changes to this expense are lost."
          confirmLabel="Leave"
          danger
          action={action}
          onConfirm={() => blocker.proceed()}
          onClose={() => blocker.reset()}
        />
      )}
    </>
  )
}
