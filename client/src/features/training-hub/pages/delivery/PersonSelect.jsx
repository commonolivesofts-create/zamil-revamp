import { useResource } from '@/features/security-administration/useAdminData.js'
import { loadLookups } from '../../trainingHubLookups.js'

/**
 * A person chooser over the Training Hub directory (GET /lookups people).
 * @param {{ id: string, value: number | null, onChange: (id: number | null) => void,
 *   exclude?: number[], disabled?: boolean, placeholder?: string }} props
 */
export default function PersonSelect({
  id,
  value,
  onChange,
  exclude = [],
  disabled = false,
  placeholder = 'Choose a person…',
}) {
  const lookups = useResource('training-hub:lookups', loadLookups)
  const people = (lookups.data?.people ?? []).filter((p) => !exclude.includes(p.personId))
  return (
    <select
      id={id}
      className="ux-select zrv-hr-input"
      value={value ?? ''}
      disabled={disabled || lookups.status !== 'ready'}
      aria-busy={lookups.status === 'loading' || undefined}
      onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
    >
      <option value="">
        {lookups.status === 'error'
          ? 'People could not be loaded'
          : lookups.status === 'loading'
            ? 'Loading people…'
            : placeholder}
      </option>
      {people.map((p) => (
        <option key={p.personId} value={p.personId}>
          {p.fullName}
          {p.personNumber ? ` (${p.personNumber})` : ''}
        </option>
      ))}
    </select>
  )
}
