import EmptyState from '@/components/feedback/EmptyState.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { ThCard } from '@/features/training-hub/pages/delivery/deliveryKit.jsx'
import EhPage from '../../components/EhPage.jsx'
import { useExpenseHub } from '../../ExpenseHubContext.js'
import { PERMISSIONS } from '../../ehRules.js'
import { setupService } from '../../services/setupService.js'
import ApprovalRouting from './ApprovalRouting.jsx'
import OptionRow, { UnitValue } from './OptionRow.jsx'
import { ViewOnly } from './SetupBits.jsx'
import { describeOption, optionGroups, optionId, unitTable } from './optionModel.js'
import { BUSINESS_UNITS } from './setupModel.js'

export default function EhOptionsPage() {
  return (
    <EhPage
      title="Expense options"
      subtitle="VAT, exchange rates, and how Expense Hub works with Oracle Fusion."
      skeleton="split"
    >
      <Options />
    </EhPage>
  )
}

const rowKey = (option) => `${optionId(option)}#${option.version}`

function Options() {
  const canManage = useExpenseHub().can(PERMISSIONS.SETUP_MANAGE)
  const options = useResource('expense-hub:options', setupService.options, {
    preserveDataOnError: true,
  })
  return (
    <ResourceState
      resource={options}
      label="the expense options"
      loadingVariant="split"
      empty={
        <EmptyState
          icon="sliders-horizontal"
          title="No options yet"
          text="The options are created when Expense Hub is installed. Ask IT to run its setup data."
        />
      }
    >
      {(rows) => {
        const units = unitTable(rows)
        return (
          <div className="th-ds-work">
            <ViewOnly canManage={canManage} />
            <div className="eh-su-cols">
              {optionGroups(rows).map((group) => (
                <ThCard key={group.key} title={group.title} icon={group.icon}>
                  <div className="th-ds-setting-list">
                    {group.rows.map((option) => (
                      <OptionRow
                        key={rowKey(option)}
                        option={option}
                        canManage={canManage}
                        onChanged={options.reload}
                      />
                    ))}
                  </div>
                </ThCard>
              ))}
            </div>
            {units.length > 0 && (
              <ThCard
                title="Per business unit"
                icon="building-2"
                hint="Full six-segment accounts of the Payables invoices, and the unit's name in Oracle Fusion."
              >
                <table className="eh-su-units">
                  <caption className="zrv-hr-sr">Accounts per business unit</caption>
                  <thead>
                    <tr>
                      <th scope="col">Setting</th>
                      {BUSINESS_UNITS.map((unit) => (
                        <th key={unit} scope="col">
                          {unit}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {units.map(({ optionKey, cells }) => (
                      <tr key={optionKey}>
                        <th scope="row">{describeOption({ optionKey }).label}</th>
                        {cells.map((option, index) => (
                          <td key={BUSINESS_UNITS[index]} data-unit={BUSINESS_UNITS[index]}>
                            {option ? (
                              <UnitValue
                                key={rowKey(option)}
                                option={option}
                                canManage={canManage}
                                onChanged={options.reload}
                              />
                            ) : (
                              <span className="eh-su-account">Not set</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ThCard>
            )}
            <ApprovalRouting />
          </div>
        )
      }}
    </ResourceState>
  )
}
