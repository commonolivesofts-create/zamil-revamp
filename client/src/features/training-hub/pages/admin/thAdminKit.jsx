// A scrollable, paged table in the HR report style, shared by the Training Hub Setup sections and
// the audit page.
import { ReportPager } from '@/features/hr/recruitment/shared/components/ReportPager.jsx'
import { EmptyTableRow } from '@/components/feedback/EmptyState.jsx'
import { emptyCopy } from '@/components/feedback/emptyStateCopy.js'

/**
 * A captioned HR report table with column heads and client-side pagination underneath.
 * `numeric` lists the column indexes that hold numbers (right-aligned).
 * @param {{ caption: string, head: string[], paged: ReturnType<typeof import('./useClientPage.js').useClientPage>,
 *   pagerLabel: string, busy?: boolean, numeric?: number[], empty?: string,
 *   children: import('react').ReactNode }} props
 */
export function ThTable({
  caption,
  head,
  paged,
  pagerLabel,
  busy = false,
  numeric = [],
  empty = 'Nothing to show.',
  children,
}) {
  return (
    <>
      <div
        className="zrv-hr-rp-tablewrap"
        role="region"
        aria-label={caption}
        aria-busy={busy || undefined}
        tabIndex={0}
      >
        <table className="zrv-hr-rp-table th-ds-table">
          <caption className="zrv-hr-sr">{caption}</caption>
          <thead>
            <tr>
              {head.map((label, index) => (
                <th
                  key={`${label}-${index}`}
                  scope="col"
                  className={numeric.includes(index) ? 'zrv-hr-is-num' : undefined}
                >
                  {label || <span className="zrv-hr-sr">Actions</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {children}
            {paged.pagination.total === 0 && (
              <EmptyTableRow
                colSpan={head.length}
                {...(typeof empty === 'string' ? emptyCopy(empty) : { title: empty })}
              />
            )}
          </tbody>
        </table>
      </div>
      <ReportPager
        page={paged.pagination.page}
        pages={paged.pagination.totalPages}
        total={paged.pagination.total}
        label={pagerLabel}
        disabled={busy}
        onPage={paged.setPage}
      />
    </>
  )
}
