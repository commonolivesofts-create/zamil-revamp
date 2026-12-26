import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { Rank, Skeleton } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import {
  AttentionList,
  Banner,
  Failure,
  Panel,
} from '@/features/hr/recruitment/recruitment-dashboard/RecruitmentPanels.jsx'
import { RECORD_STATUSES, STATUS_TEXT } from '@/features/hr/employee-services/shared/formRecords.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-insight-report.css'
import '@/styles/hr-recruitment-dashboard.css'
import '@/styles/quality-technical.css'
import { toolTrialService } from '../new-tool-trial/toolTrialService.js'
import { trialService } from '../trial-request/trialService.js'
import { validationService } from '../validation-request/validationService.js'
import { QT_BREADCRUMB, permissionOf, reportPath } from '../shared/qtConfig.js'
import { QT_FORMS } from '../shared/qtForms.js'
import { inProcess, loadFigures } from './dashboardModel.js'

const SERVICES = Object.freeze({
  'qt-tool-trial': toolTrialService,
  'qt-trial': trialService,
  'qt-validation': validationService,
})
// Icon and existing dashboard colour (--rd-<color>) of each form.
const LOOK = Object.freeze({
  'qt-tool-trial': { icon: 'wrench', color: 'requisitions' },
  'qt-trial': { icon: 'flask-conical', color: 'offers' },
  'qt-validation': { icon: 'clipboard-check', color: 'violet' },
})
const formOf = (key) => QT_FORMS.find((spec) => spec.key === key)
const waitingItems = (figures) =>
  (figures?.waiting ?? []).map((item) => ({
    key: `${item.form}-${item.value}`,
    label: `${item.label} · ${formOf(item.form).noun.toLowerCase()}`,
    count: item.count,
    to: reportPath(formOf(item.form).path),
    ...LOOK[item.form],
  }))
const ranked = (options, items) =>
  options.map((option, index) => ({
    key: option.value,
    label: option.label,
    count: items?.[index].count,
  }))

export default function QualityDashboardPage() {
  const permissions = usePermissions()
  const forms = QT_FORMS.filter((spec) => permissions.can(permissionOf(spec, 'VIEW')))
  const [round, setRound] = useState(0)
  const figures = useResource(
    forms.length ? `qt-dashboard:${round}:${forms.map((spec) => spec.key)}` : null,
    (signal) =>
      loadFigures(async (spec, filters) => {
        const page = await SERVICES[spec.key].list({ page: 1, limit: 1, ...filters }, { signal })
        return page.pagination.total
      }, forms),
    { keepPreviousData: true },
  )
  const { data } = figures
  const shows = (key) => forms.some((spec) => spec.key === key)
  // Tool trials end in Pass or Redo, trial requests in Passed or Failed.
  const outcomes = [...(data?.results ?? []), ...(data?.trials ?? [])]
  const passed = outcomes.reduce((sum, item) => sum + (item.value === 'pass' ? item.count : 0), 0)
  const decided = outcomes.reduce((sum, item) => sum + item.count, 0)
  const cards = [
    {
      form: 'qt-tool-trial',
      title: 'Tool trials by reason',
      icon: 'wrench',
      field: 'trialReason',
      figures: data?.reasons,
    },
    {
      form: 'qt-tool-trial',
      title: 'Pass and redo',
      icon: 'rotate-ccw',
      hint: 'Tool trials with a technical result',
      field: 'passRedo',
      figures: data?.results,
    },
    {
      form: 'qt-trial',
      title: 'Trial results',
      icon: 'flask-conical',
      field: 'trialResult',
      figures: data?.trials,
    },
    {
      form: 'qt-validation',
      title: 'Validations by equipment',
      icon: 'clipboard-check',
      field: 'equipment',
      figures: data?.equipment,
    },
  ].filter((card) => shows(card.form))
  return (
    <div className="zrv-hr zrv-hr--qt-dashboard zrv-rd">
      <header className="zrv-rd-head">
        <div>
          <nav aria-label="Breadcrumb">
            <ol className="zrv-rd-crumb">
              {QT_BREADCRUMB.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          </nav>
          <h1 className="zrv-rd-title">Quality & Technical dashboard</h1>
          <p className="zrv-rd-sub">Tool trials, trial requests and validations, all dates</p>
        </div>
        <div className="zrv-rd-head__tools">
          <button
            type="button"
            className="zrv-rd-icon"
            title="Refresh"
            aria-label="Refresh"
            onClick={() => setRound((value) => value + 1)}
          >
            <OrvexaIcon name="refresh-cw" size={16} />
          </button>
        </div>
      </header>
      {!forms.length ? (
        <p className="zrv-admin-hint">
          You do not have access to any Quality & Technical form yet. Ask an administrator.
        </p>
      ) : figures.status === 'error' ? (
        <Failure resource={figures} />
      ) : (
        <>
          <Banner
            label="Quality & Technical at a glance"
            hero={{
              icon: 'hourglass',
              label: 'In process now',
              value: inProcess(data),
              hint: forms.map((spec) => spec.title).join(', '),
            }}
            counters={forms.map((spec, index) => ({
              key: spec.key,
              label: `${spec.noun}s in process`,
              value: data?.forms[index].statuses.INPROCESS,
              ...LOOK[spec.key],
            }))}
            {...((shows('qt-tool-trial') || shows('qt-trial')) && {
              gauge: {
                label: 'Trials passed',
                part: data && passed,
                of: data && decided,
                unit: 'trials with a result',
              },
            })}
          />
          <div className="zrv-rd-grid">
            <div className="zrv-rd-span-8 zrv-rd-stack">
              <Panel
                title="Requests by status"
                icon="layers"
                hint="Open a form's report for the list"
              >
                <div className="zrv-qt-tablewrap">
                  <table className="zrv-qt-table zrv-qt-table--counts">
                    <caption className="zrv-hr-sr">Requests by form and status</caption>
                    <thead>
                      <tr>
                        <th scope="col">Form</th>
                        {RECORD_STATUSES.map((status) => (
                          <th key={status} scope="col">
                            {STATUS_TEXT[status]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {forms.map((spec, index) => (
                        <tr key={spec.key}>
                          <th scope="row">
                            <Link to={reportPath(spec.path)}>{spec.title}</Link>
                          </th>
                          {RECORD_STATUSES.map((status) => (
                            <td key={status}>
                              {data ? data.forms[index].statuses[status] : <Skeleton />}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
              <div className="zrv-qt-ranks">
                {cards.map((card) => (
                  <Panel
                    key={card.title}
                    title={card.title}
                    icon={card.icon}
                    hint={card.hint}
                    to={reportPath(formOf(card.form).path)}
                  >
                    <Rank
                      items={ranked(formOf(card.form).fields[card.field].options, card.figures)}
                    />
                  </Panel>
                ))}
              </div>
            </div>
            <Panel
              title="Waiting for"
              icon="hourglass"
              hint="In-process requests by next step"
              className="zrv-rd-span-4"
            >
              <AttentionList items={waitingItems(data)} />
            </Panel>
          </div>
        </>
      )}
    </div>
  )
}
