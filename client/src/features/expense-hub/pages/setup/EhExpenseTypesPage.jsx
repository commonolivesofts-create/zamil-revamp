import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { localList } from '@/features/hr/employee-services/shared/localList.js'
import { InsightReport } from '@/features/hr/recruitment/shared/components/InsightReport.jsx'
import EhPage from '../../components/EhPage.jsx'
import { EhPill, TypeBubble } from '../../components/EhBits.jsx'
import { useExpenseHub } from '../../ExpenseHubContext.js'
import { EH_BREADCRUMB, fmtDateTime, fmtMoney } from '../../ehFormat.js'
import { PERMISSIONS, parseSar } from '../../ehRules.js'
import { setupService } from '../../services/setupService.js'
import { onlyThis } from '../approvals/queueColumns.jsx'
import ExpenseTypeDialog from './ExpenseTypeDialog.jsx'
import {
  CATEGORY_LABEL,
  LIMIT_ACTION_LABEL,
  STATUSES,
  matchType,
  rateText,
  receiptText,
  rulesOf,
} from './expenseTypeModel.js'
import '@/styles/expense-hub-setup.css'

const TITLE = 'Expense types'
const FIELDS = [
  { key: 'search', label: 'Search', type: 'search', placeholder: 'Name, code or account' },
  {
    key: 'category',
    label: 'Category',
    type: 'select',
    options: Object.entries(CATEGORY_LABEL).map(([value, label]) => ({ value, label })),
  },
  { key: 'status', label: 'Status', type: 'select', options: STATUSES },
]
const INITIAL = Object.freeze({ search: '', category: '', status: '' })

const limitText = (type) =>
  type.defaultLimitSar === null
    ? 'No limit'
    : `${fmtMoney(type.defaultLimitSar)} (${LIMIT_ACTION_LABEL[type.limitAction]})`
const statusText = (type) =>
  [type.active ? 'Active' : 'Inactive', type.isPlaceholder && 'Placeholder']
    .filter(Boolean)
    .join(', ')

const COLUMNS = [
  {
    key: 'name',
    label: 'Type',
    sort: 'name',
    text: (type) => `${type.name} (${type.typeCode})`,
    render: (type) => (
      <span className="eh-su-type">
        <TypeBubble icon={type.icon} size={16} />
        <span>
          <b>{type.name}</b>
          <small>{type.typeCode}</small>
        </span>
      </span>
    ),
  },
  {
    key: 'category',
    label: 'Category',
    sort: 'category',
    text: (type) => [CATEGORY_LABEL[type.category], rateText(type)].filter(Boolean).join(', '),
    render: (type) => (
      <>
        {CATEGORY_LABEL[type.category]}
        {rateText(type) && <small>{rateText(type)}</small>}
      </>
    ),
  },
  {
    key: 'naturalAccount',
    label: 'Account',
    sort: 'naturalAccount',
    width: 100,
    render: (type) => type.naturalAccount,
  },
  {
    key: 'defaultLimitSar',
    label: 'Default limit',
    sort: 'defaultLimitSar',
    align: 'end',
    text: limitText,
    render: (type) =>
      type.defaultLimitSar === null ? (
        'No limit'
      ) : (
        <>
          <b>{fmtMoney(type.defaultLimitSar)}</b>
          <small>{LIMIT_ACTION_LABEL[type.limitAction]}</small>
        </>
      ),
  },
  { key: 'receipt', label: 'Receipt', render: receiptText },
  {
    key: 'rules',
    label: 'Rules',
    text: (type) => rulesOf(type).join(', '),
    render: (type) => rulesOf(type).join(', ') || 'None',
  },
  {
    key: 'status',
    label: 'Status',
    sort: 'active',
    text: statusText,
    render: (type) => (
      <span className="eh-su-pills">
        <EhPill tone={type.active ? 'ok' : undefined}>{type.active ? 'Active' : 'Inactive'}</EhPill>
        {type.isPlaceholder && (
          <EhPill tone="warn" title="Placeholder values until Finance confirms the list">
            Placeholder
          </EhPill>
        )}
      </span>
    ),
  },
]

const createSource = () =>
  localList(() => setupService.expenseTypes().then((items) => ({ items })), {
    match: matchType,
    searchText: (type) =>
      `${type.name} ${type.nameAr ?? ''} ${type.typeCode} ${type.naturalAccount}`,
    valueFor: (type, key) =>
      key === 'defaultLimitSar'
        ? type.defaultLimitSar && parseSar(type.defaultLimitSar)
        : key === 'active'
          ? Number(type.active)
          : type[key],
  })

export default function EhExpenseTypesPage() {
  return (
    <EhPage title={TITLE} bare>
      <ExpenseTypes />
    </EhPage>
  )
}

function ExpenseTypes() {
  const canManage = useExpenseHub().can(PERMISSIONS.SETUP_MANAGE)
  const [source] = useState(createSource)
  const [reloadToken, setReloadToken] = useState(0)
  // The type being changed, 'new', or null while the dialog is closed.
  const [editing, setEditing] = useState(null)
  const accounts = useResource(canManage ? 'expense-hub:accounts' : null, setupService.accounts, {
    preserveDataOnError: true,
  })
  const changed = () => {
    source.reset()
    setReloadToken((value) => value + 1)
  }
  const open = (type) => {
    if (accounts.status === 'error') accounts.reload()
    setEditing(type)
  }
  const columns = canManage
    ? [
        ...COLUMNS,
        {
          key: 'actions',
          label: 'Action',
          width: 80,
          export: false,
          render: (type) => (
            <button
              type="button"
              className="zrv-ir-btn zrv-ir-btn--utility"
              title={`Edit ${type.name}`}
              aria-label={`Edit ${type.name}`}
              onClick={onlyThis(() => open(type))}
            >
              <OrvexaIcon name="pencil" size={15} />
            </button>
          ),
        },
      ]
    : COLUMNS

  return (
    <>
      <InsightReport
        variant="eh-su-types"
        title={TITLE}
        subtitle="What employees can claim, the account it is charged to, and its limits and receipt rules."
        heading="All expense types"
        breadcrumb={EH_BREADCRUMB}
        resourceKey="expense-types"
        list={source.list}
        onRefresh={source.reset}
        reloadToken={reloadToken}
        empty="No expense types match. Try another name, code or account."
        initial={INITIAL}
        fields={FIELDS}
        columns={columns}
        cards={[]}
        defaultSort={{ key: 'sortOrder', order: 'asc' }}
        numberOf={(type) => type.typeCode}
        rowKey={(type) => type.typeId}
        tools={
          canManage && (
            <button
              type="button"
              className="zrv-ir-btn zrv-ir-btn--primary"
              onClick={() => open('new')}
            >
              <OrvexaIcon name="plus" size={16} />
              New expense type
            </button>
          )
        }
        summary={(type) => ({
          heading: type.name,
          meta: statusText(type),
          facts: [
            ['Arabic name', type.nameAr],
            ['Category', CATEGORY_LABEL[type.category]],
            ['Rate', rateText(type)],
            ['Natural account', type.naturalAccount],
            ['Default limit', limitText(type)],
            ['Receipt required', receiptText(type)],
            ['Justification', type.justificationReq ? 'Required' : 'Not required'],
            ['Attendees', type.attendeesReq ? 'Required' : 'Not required'],
            ['Input VAT', type.vatEligible ? 'Recoverable' : 'Not recoverable'],
            ['Sort order', String(type.sortOrder)],
            ['Status', statusText(type)],
            ['Last change', fmtDateTime(type.updatedAt)],
          ],
        })}
      />
      {editing && (
        <ExpenseTypeDialog
          key={editing === 'new' ? 'new' : editing.typeId}
          type={editing === 'new' ? null : editing}
          accounts={accounts}
          onChanged={changed}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
