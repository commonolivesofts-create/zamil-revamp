import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ROLES } from './qtAccess.js'
import { setDemoRole } from './demoRole.js'

// DEMO ONLY: which department the viewer acts as. `target` is the first section this
// department can fill now. Unsaved answers are saved or dropped before switching.
export function RoleSwitcher({ spec, role, dirty, target, onGo }) {
  const owners = new Set(spec.sections.map((section) => section.owner).filter(Boolean))
  return (
    <div className="zrv-qt-role">
      <label htmlFor="qt-demo-role">
        <OrvexaIcon name="users-round" size={16} />
        <span>Demo: acting as</span>
      </label>
      <select
        id="qt-demo-role"
        className="ux-select zrv-hr-input"
        value={role}
        disabled={dirty}
        aria-describedby="qt-demo-role-note"
        onChange={(event) => setDemoRole(event.target.value)}
      >
        {ROLES.filter((item) => owners.has(item.code) || item.code === 'TECHNICAL').map((item) => (
          <option key={item.code} value={item.code}>
            {item.name}
          </option>
        ))}
      </select>
      <span id="qt-demo-role-note" className="zrv-qt-role__note">
        {dirty
          ? 'Save your changes to act as another department.'
          : target
            ? `You can fill: ${target.title}`
            : 'This department has nothing to fill at this stage.'}
      </span>
      {target && !dirty && (
        <button
          type="button"
          className="btn-secondary zrv-hr-btn"
          onClick={() => onGo(target.step)}
        >
          Go to section
        </button>
      )}
    </div>
  )
}
