// Function permissions from Security Administration (Phase 2 of the hub unification plan).
// Every page except the Manager View shows organisation-wide data and needs its own permission.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { PERMISSIONS, type EmployeeRow } from '@attendance/shared';
import type { ManagerRepository } from './modules/manager/repository';
import { fakeReport, H, signIn, testApp, testConfig } from './test-utils';

const UUID = '00000000-0000-4000-8000-000000000000';

/** Every route that reads or changes organisation-wide data. */
const GUARDED: [method: 'get' | 'post' | 'put' | 'delete', path: string][] = [
  ['get', '/dashboard'],
  ['get', '/leave-requests/defaults'],
  ['post', '/leave-requests/list'],
  ['post', '/employees/list'],
  ['post', '/employees/export'],
  ['post', '/absences/list'],
  ['post', '/absences/export'],
  ['post', '/attendance-card/list'],
  ['post', '/attendance-card/export'],
  ['post', '/attendance-card/upload'],
  ['post', '/timesheet/list'],
  ['post', '/timesheet/export'],
  ['post', '/payroll-file/list'],
  ['post', '/payroll-file/export'],
  ['post', '/payroll-file/adjustment'],
  ['post', '/alerts/list'],
  ['post', '/alerts/export'],
  ['post', '/daily-attendance/list'],
  ['post', '/daily-attendance/export'],
  ['get', '/processing/departments'],
  ['get', '/processing/employees?department=IT'],
  ['post', '/processing/run'],
  ['post', '/shifts/list'],
  ['post', '/shifts/export'],
  ['get', '/shifts/choices'],
  ['get', `/shifts/${UUID}`],
  ['post', '/shifts'],
  ['put', `/shifts/${UUID}`],
  ['delete', `/shifts/${UUID}`],
  ['post', '/shift-details/list'],
  ['get', `/shift-details/${UUID}`],
  ['put', `/shift-details/${UUID}`],
  ['post', '/timetables/list'],
  ['post', '/timetables/export'],
  ['get', '/timetables/employee/1001'],
  ['post', '/timetables'],
  ['put', `/timetables/${UUID}`],
  ['delete', `/timetables/${UUID}`],
  ['post', '/occasions/list'],
  ['post', '/occasions/export'],
  ['post', '/occasions'],
  ['put', '/occasions/1'],
  ['delete', '/occasions/1'],
  ['post', '/contractors/list'],
  ['post', '/contractors/export'],
  ['get', '/contractors/choices'],
  ['get', '/contractors/lookup?conNumber=1'],
  ['post', '/contractors'],
  ['put', '/contractors/1'],
  ['delete', '/contractors/1'],
  ['post', '/contractor-employees/list'],
  ['post', '/contractor-employees/export'],
  ['get', '/contractor-employees/options'],
  ['post', '/contractor-employees'],
  ['put', '/contractor-employees/1'],
  ['delete', '/contractor-employees/1'],
  ['get', '/contractor-summary/options'],
  ['post', '/contractor-summary/run'],
  ['post', '/contractor-summary/export'],
];

const employee = (n: number) => ({ employeeNumber: String(n) }) as unknown as EmployeeRow;

describe('attendance function permissions', () => {
  it('refuses every organisation-wide route to a user with ATTENDANCE.HUB:VIEW only', async () => {
    const app = testApp();
    const cookies = await signIn(app, '1001:hub');
    for (const [method, path] of GUARDED) {
      const res = await request(app)[method](`/api/v1${path}`).set(H).set('Cookie', cookies);
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(403);
      expect(res.body.error.details.reason, `${method.toUpperCase()} ${path}`).toBe(
        'MISSING_PERMISSION',
      );
      // Refused for a named function key, never for hub access alone.
      const required: string[] = res.body.error.details.required;
      expect(required.length, `${method.toUpperCase()} ${path}`).toBeGreaterThan(0);
      expect(required, `${method.toUpperCase()} ${path}`).not.toContain(PERMISSIONS.HUB_VIEW);
    }
  });

  it('still asks for sign-in first on a guarded route', async () => {
    await request(testApp()).get('/api/v1/dashboard').set(H).expect(401);
  });

  it('lets a manager with HUB:VIEW only open the Manager View (own team only)', async () => {
    const manager = { team: async () => [] } as unknown as ManagerRepository;
    const app = testApp({ repositories: { manager } });
    const cookies = await signIn(app, '1001:hub');
    await request(app).get('/api/v1/manager').set(H).set('Cookie', cookies).expect(200);
  });

  it('separates viewing from exporting', async () => {
    const report = fakeReport([employee(1)]);
    const app = testApp({ repositories: { employees: report.repository } });
    const viewer = await signIn(app, `1001:+${PERMISSIONS.EMPLOYEE_DETAILS_VIEW}`);
    await request(app).post('/api/v1/employees/list').set(H).set('Cookie', viewer).expect(200);
    const refused = await request(app)
      .post('/api/v1/employees/export')
      .set(H)
      .set('Cookie', viewer)
      .send({})
      .expect(403);
    expect(refused.body.error.details.required).toEqual([
      PERMISSIONS.EMPLOYEE_DETAILS_VIEW,
      PERMISSIONS.EMPLOYEE_DETAILS_EXPORT,
    ]);
    expect(report.calls.export).toHaveLength(0);

    const exporter = await signIn(
      app,
      `1001:+${PERMISSIONS.EMPLOYEE_DETAILS_VIEW}|${PERMISSIONS.EMPLOYEE_DETAILS_EXPORT}`,
    );
    const csv = await request(app)
      .post('/api/v1/employees/export')
      .set(H)
      .set('Cookie', exporter)
      .send({});
    expect(csv.status).not.toBe(403);
  });

  it('separates viewing setup data from changing it', async () => {
    const app = testApp();
    const viewer = await signIn(app, `1001:+${PERMISSIONS.SHIFTS_VIEW}`);
    await request(app)
      .post('/api/v1/shifts')
      .set(H)
      .set('Cookie', viewer)
      .send({ shiftName: 'Morning' })
      .expect(403);
  });

  it('serves the shift picker to any page that needs it', async () => {
    const app = testApp();
    const cookies = await signIn(app, `1001:+${PERMISSIONS.TIMETABLES_VIEW}`);
    const res = await request(app).get('/api/v1/shifts/choices').set(H).set('Cookie', cookies);
    expect(res.status).not.toBe(403);
  });

  it('waives only hub access while ZAMIL_HUB_ACCESS_ENFORCED=false', async () => {
    const config = testConfig();
    config.auth.zamil.enforceHubAccess = false;
    const report = fakeReport([employee(1)]);
    const app = testApp({ config, repositories: { employees: report.repository } });
    const cookies = await signIn(app, '1001:none');
    await request(app).post('/api/v1/employees/list').set(H).set('Cookie', cookies).expect(403);
    expect(report.calls.list).toHaveLength(0);
    // The page shows what the API allows: the hub, and no function.
    const me = await request(app).get('/api/v1/auth/me').set(H).set('Cookie', cookies).expect(200);
    expect(me.body.permissions).toEqual([PERMISSIONS.HUB_VIEW]);
  });
});
