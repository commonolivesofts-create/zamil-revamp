import { Card, Hero, Hint } from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import { groupAmount, plural } from '../../ehFormat.js'
import { sumSar } from '../../ehRules.js'

const EVERY_ROW = 100_000

/** Overview card: the money in the rows the filters leave. `amountOf(row)`: SAR text. */
export const amountCard = (source, { index, label, noun, amountOf }) => ({
  key: 'amount',
  load: async ({ query }) => {
    const { items } = await source.list({ ...query, limit: EVERY_ROW })
    return { total: sumSar(items.map(amountOf)), count: items.length }
  },
  render: (data) => (
    <Card
      index={index}
      icon="banknote"
      label={label}
      theme="amber"
      aside={<Hint>{data && plural(data.count, noun)}</Hint>}
    >
      {data ? (
        <div className="zrv-ir-ov__hero eh-ap-amount">
          <b>{groupAmount(data.total)}</b>
          <span>SAR</span>
        </div>
      ) : (
        <Hero />
      )}
    </Card>
  ),
})
