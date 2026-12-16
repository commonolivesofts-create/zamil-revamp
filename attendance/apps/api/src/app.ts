// Express application factory. Every dependency is injected so tests build their own app.
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { webAppHandlers } from '@zamil/hub-kit/web-app';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { API_BASE } from '@attendance/shared';
import type { IdentityRepository } from './auth/identity';
import { sessionMiddleware } from './auth/middleware';
import { authRoutes } from './auth/routes';
import type { SessionService } from './auth/session';
import { attendanceZamil, type ZamilResolver, type ZamilRevoker } from './auth/zamil';
import type { AppConfig } from './config';
import type { Db } from './db/oracle';
import { errorHandler, notFound, requireAppHeader } from './middleware/http';
import { absenceRoutes } from './modules/absences/routes';
import { alertRoutes } from './modules/alerts/routes';
import { contractorRoutes } from './modules/contractors/routes';
import { dailyAttendanceRoutes } from './modules/dailyAttendance/routes';
import { dashboardRoutes } from './modules/dashboard/routes';
import { leaveRequestRoutes } from './modules/leaveRequests/routes';
import { managerRoutes } from './modules/manager/routes';
import { employeeRoutes } from './modules/employees/routes';
import { healthRoutes } from './modules/health/routes';
import { attendanceCardRoutes } from './modules/attendanceCard/routes';
import { occasionRoutes } from './modules/occasions/routes';
import { payrollFileRoutes } from './modules/payrollFile/routes';
import { processingRoutes } from './modules/processing/routes';
import { shiftRoutes } from './modules/shifts/routes';
import { timesheetRoutes } from './modules/timesheet/routes';
import { timetableRoutes } from './modules/timetables/routes';
import { buildRepositories, type Repositories } from './services';

/** apps/web/dist, built by `npm run build`. */
const WEB_DIST = path.resolve(import.meta.dirname, '..', '..', 'web', 'dist');

export interface AppDeps {
  config: AppConfig;
  logger: Logger;
  db: Db;
  sessions: SessionService;
  identities: IdentityRepository;
  /** Overrides for tests (default: Oracle repositories over `db`). */
  repositories?: Partial<Repositories>;
  /** Test seams (default: the packages/hub-kit client built from config.auth.zamil). */
  resolveZamil?: ZamilResolver;
  revokeZamil?: ZamilRevoker;
}

export function createApp(deps: AppDeps): Express {
  const { config, logger, db, sessions } = deps;
  const r = buildRepositories(db, deps.repositories, config.ebsSource);
  const zamil = attendanceZamil(config.auth.zamil);
  const zamilAuth = {
    resolveZamil: deps.resolveZamil ?? ((req) => zamil.resolve(req)),
    assertHubAccess: zamil.assertHubAccess,
  } satisfies Pick<Parameters<typeof authRoutes>[0], 'resolveZamil' | 'assertHubAccess'>;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && incoming.length <= 64 ? incoming : randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      autoLogging: { ignore: (req) => req.url === `${API_BASE}/health` },
    }),
  );
  // No CORS: the web app is same-origin through the Vite proxy.
  app.use(helmet());
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(requireAppHeader);
  api.use(healthRoutes(db));
  api.use(
    sessionMiddleware({ sessions, ...zamilAuth, enforcePermissions: zamil.enforceHubAccess }),
  );
  api.use(
    authRoutes({
      enforcePermissions: zamil.enforceHubAccess,
      sessions,
      identities: deps.identities,
      ...zamilAuth,
      revokeZamil: deps.revokeZamil ?? ((req, res) => zamil.revoke(req, res)),
    }),
  );
  api.use(employeeRoutes(r.employees));
  api.use(absenceRoutes(r.absences));
  api.use(shiftRoutes({ shifts: r.shifts, list: r.shiftList, weekList: r.shiftWeekList }));
  api.use(timetableRoutes({ timetables: r.timetables, list: r.timetableList }));
  api.use(
    processingRoutes({ processing: r.processing, onProcessed: () => r.dashboard.invalidate?.() }),
  );
  api.use(timesheetRoutes({ list: r.timesheet }));
  api.use(payrollFileRoutes({ payroll: r.payroll }));
  api.use(alertRoutes({ alerts: r.alerts }));
  api.use(dashboardRoutes({ dashboard: r.dashboard }));
  api.use(dailyAttendanceRoutes({ daily: r.daily }));
  api.use(leaveRequestRoutes({ leave: r.leave }));
  api.use(managerRoutes({ manager: r.manager }));
  api.use(
    contractorRoutes({
      contractors: r.contractors,
      employees: r.conEmployees,
      summary: r.contractorSummary,
    }),
  );
  api.use(occasionRoutes({ occasions: r.occasions, list: r.occasionList }));
  api.use(attendanceCardRoutes({ list: r.attendanceCardList, importer: r.attendanceImporter }));
  app.use(API_BASE, api);
  // In production the API also serves the built web app (packages/hub-kit/src/web-app.ts).
  const web = webAppHandlers({ dist: WEB_DIST, serveStatic: express.static });
  if (web) app.use(web);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
