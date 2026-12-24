import { useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { COMMON_TEXT } from '@/features/hr/recruitment/shared/text/commonText.js'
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
import { QT_BREADCRUMB, QT_DEMO, QT_PATHS, reportPath } from '../shared/qtConfig.js'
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
  const [round, setRound] = useState(0)
  const figures = useResource(
    `qt-dashboard:${round}`,
    (signal) =>
      loadFigures(async (spec, filters) => {
        const page = await SERVICES[spec.key].list({ page: 1, limit: 1, ...filters }, { signal })
        return page.pagination.total
      }),
    { keepPreviousData: true },
  )
  const { data } = figures
  const passed = data?.results.find((item) => item.value === 'pass').count
  const redo = data?.results.find((item) => item.value === 'redo').count
  const trialFields = formOf('qt-trial').fields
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
          {QT_DEMO && (
            <span title={COMMON_TEXT.demoNote}>
              <Badge tone="warn">{COMMON_TEXT.demoBadge}</Badge>
            </span>
          )}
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
      {figures.status === 'error' ? (
        <Failure resource={figures} />
      ) : (
        <>
          <Banner
            label="Quality & Technical at a glance"
            hero={{
              icon: 'hourglass',
              label: 'In process now',
              value: inProcess(data),
              hint: 'Requests of all three forms',
            }}
            counters={QT_FORMS.map((spec, index) => ({
              key: spec.key,
              label: `${spec.noun}s in process`,
              value: data?.forms[index].statuses.INPROCESS,
              ...LOOK[spec.key],
            }))}
            gauge={{
              label: 'Trials passed',
              part: passed,
              of: data ? passed + redo : undefined,
              unit: 'trials with a result',
            }}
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
                      {QT_FORMS.map((spec, index) => (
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
                <Panel
                  title="Trials by reason"
                  icon="flask-conical"
                  to={reportPath(QT_PATHS.trial)}
                >
                  <Rank items={ranked(trialFields.trialReason.options, data?.reasons)} />
                </Panel>
                <Panel
                  title="Pass and redo"
                  icon="rotate-ccw"
                  hint="Trials with a technical result"
                  to={reportPath(QT_PATHS.trial)}
                >
                  <Rank items={ranked(trialFields.passRedo.options, data?.results)} />
                </Panel>
                <Panel
                  title="Validations by equipment"
                  icon="clipboard-check"
                  to={reportPath(QT_PATHS.validation)}
                >
                  <Rank
                    items={ranked(
                      formOf('qt-validation').fields.equipment.options,
                      data?.equipment,
                    )}
                  />
                </Panel>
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
