import { Pill } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { apiClient } from '@/services/api/apiClient.js'
import { useResource } from '@/features/security-administration/useAdminData.js'
import {
  DetailList,
  Panel,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import '@/styles/material-disposal.css'
import '@/styles/overtime-requisition.css'
import {
  APPROVAL_ROLES,
  DIVISION_LABEL,
  OVERTIME,
  approvalLabel,
  statusLabel,
} from './overtimeRequisition.js'

const date = (value) => (value ? enDate(value) || value : '—')
const APPROVAL_TONE = { Accepted: 'ok', Rejected: 'bad', Draft: 'warn' }

/** Read-only view of a saved slip: the CI3 header, lines, approval panel and workflow history. */
export function OvertimeRecordView({ record, actions }) {
  return (
    <>
      <Panel title="Requisition details" actions={actions}>
        <DetailList
          items={[
            ['Reference', record.reference],
            ['Division', DIVISION_LABEL[record.division] ?? record.division],
            ['From', record.from],
            ['To (direct manager)', record.to],
            ['Created by', record.createdBy],
            ['Created on', date(record.created)],
            ['Status', statusLabel(record.status)],
          ]}
        />
      </Panel>
      <Panel title="Employees">
        {!record.lines.length ? (
          <p>No employees recorded.</p>
        ) : (
          <div className="zrv-md-tablewrap">
            <table className="zrv-md-table">
              <caption className="zrv-hr-sr">Overtime employees</caption>
              <thead>
                <tr>
                  <th scope="col">S/N</th>
                  <th scope="col">Emp no</th>
                  <th scope="col">Name</th>
                  <th scope="col">Department</th>
                  <th scope="col">Job assignment</th>
                  <th scope="col">Work assignment</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                {record.lines.map((line, index) => (
                  <tr key={line.line ?? index}>
                    <td>{line.line ?? index + 1}</td>
                    <td>{line.employeeNumber || '—'}</td>
                    <td>{line.name || '—'}</td>
                    <td>{line.department || '—'}</td>
                    <td>{line.jobAssignment || '—'}</td>
                    <td>{line.workAssignment || '—'}</td>
                    <td>{date(line.date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel title="Approvals">
        <dl className="zrv-otr-approvals">
          {APPROVAL_ROLES.map(([key, role]) => {
            const label = approvalLabel(record.approvals?.[key])
            return (
              <div key={key}>
                <dt>{role}</dt>
                <dd>
                  <Pill tone={APPROVAL_TONE[label]}>{label}</Pill>
                </dd>
              </div>
            )
          })}
        </dl>
      </Panel>
      <Panel title="Approval history">
        {!record.history?.length && <p>No workflow actions recorded.</p>}
        {record.history?.map((step, index) => (
          <DetailList
            key={index}
            items={[
              ['Recipient', step.recipient],
              ['Status', step.status],
              ['Action', step.action],
              ['Started', step.started],
              ['Finished', step.finished],
            ]}
          />
        ))}
      </Panel>
    </>
  )
}

/** Loads one slip by id (report drawer). */
export function OvertimeDetail({ id, onEdit }) {
  const resource = useResource(
    id,
    async (signal) =>
      (await apiClient.get(`${OVERTIME.base}/${encodeURIComponent(id)}`, { signal })).data,
  )
  return (
    <ResourceState resource={resource} label="Overtime requisition">
      {(record) => (
        <OvertimeRecordView
          record={record}
          actions={
            record.status === 'Draft' &&
            record.isOwner &&
            !record.history?.length &&
            onEdit && (
              <button className="btn-secondary" type="button" onClick={() => onEdit(record)}>
                Edit draft
              </button>
            )
          }
        />
      )}
    </ResourceState>
  )
}
