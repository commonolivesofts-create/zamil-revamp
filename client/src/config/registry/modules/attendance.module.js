// Attendance System: the React + Node app in attendance/ (http://localhost:7388/ in development),
// on the same sign-in. Security Administration decides who may open it: the hub's backend reads
// the caller's ATTENDANCE permissions from GET /api/v1/access-control/me/hub-context
// (packages/hub-kit) and refuses everyone without ATTENDANCE.HUB:VIEW. Register with
// `npm run db:rbac-register -- --target=TEST --module=ATTENDANCE`; per-function resources are
// added in Phase 2 of the hub unification plan (docs/server/rbac-hubs.md). The frozen CI3 app
// (zamil-attendance/) remains a fallback URL.
import { defineModule } from '../defineModule.js'

export default defineModule({
  code: 'ATTENDANCE',
  name: 'Attendance System',
  description: 'Daily attendance, timesheets, shifts, leave, contractors and the payroll file.',
  displayOrder: 0,
  resources: [
    {
      code: 'HUB',
      name: 'Attendance System access',
      description:
        'Open the Attendance System. Every other Attendance permission also needs this one.',
      actions: ['VIEW'],
      navigation: [
        {
          id: 'attendance-system',
          type: 'external',
          href: { env: 'VITE_EXTERNAL_ATTENDANCE_SYSTEM' },
          title: 'Attendance System',
          icon: 'calendar-clock',
          group: 'human-resources',
          order: 998,
        },
      ],
    },
  ],
})
