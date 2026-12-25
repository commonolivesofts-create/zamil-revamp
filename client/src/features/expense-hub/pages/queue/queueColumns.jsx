import { Card, Donut } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { AGES } from './queueModel.js'

/** "Waiting time" overview card; the list's query needs an `age` key. */
export const ageCard = {
  key: 'age',
  load: async ({ omit, count }) => {
    const base = omit(['age'])
    const [all, ...parts] = await Promise.all([
      count(base),
      ...AGES.map((age) => count({ ...base, age: age.key })),
    ])
    return { all, parts }
  },
  render: (data, { pick }) => (
    <Card index={1} icon="clock" label="Waiting time" theme="amber">
      <Donut
        total={data?.all}
        all={pick({ age: '' }).onPick}
        unit="waiting"
        unitBelow
        items={AGES.map((age, index) => ({
          ...age,
          count: data?.parts[index],
          ...pick({ age: age.key }),
        }))}
      />
    </Card>
  ),
}

export const personColumn = {
  key: 'employee',
  label: 'Employee',
  sort: 'claimantName',
  text: (row) => row.claimantName,
  render: (row) => (
    <>
      <b>{row.claimantName}</b>
      <small>{row.businessUnit}</small>
    </>
  ),
}

/** A row's own button: it must not also open the row. */
export const onlyThis = (handler) => (event) => {
  event.stopPropagation()
  handler(event)
}
