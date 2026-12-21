import { createEmployeeClearanceRouter } from './employee-clearance/employeeClearance.routes.js';
import { createEmployeeClearanceService } from './employee-clearance/employeeClearance.service.js';
import { createIdeaRouter } from './share-an-idea/idea.routes.js';
import { createIdeaService } from './share-an-idea/idea.service.js';
import { createPersonalStatusRepository } from './personal-status-change/personalStatusChange.repository.js';
import { createPersonalStatusRoutes } from './personal-status-change/personalStatusChange.routes.js';
import { createPersonalStatusService } from './personal-status-change/personalStatusChange.service.js';
import { createProjectCharterRouter } from './project-charter/projectCharter.routes.js';
import { createProjectCharterService } from './project-charter/projectCharter.service.js';
import { createTransferRequestRouter } from './transfer-request/transferRequest.routes.js';
import { createTransferRequestService } from './transfer-request/transferRequest.service.js';

/** Compose HR employee-service features under their existing API paths. */
export function registerEmployeeServicesRoutes(router, deps, shared) {
  const { db, authenticate, authorize, auditService, authorizationService, employeeDirectory } =
    shared;
  const holds = (userId, permission) => authorizationService.holds(userId, permission);

  const personalStatusRepository =
    deps.personalStatusRepository ?? createPersonalStatusRepository();
  const personalStatusService =
    deps.personalStatusService ??
    createPersonalStatusService({
      repository: personalStatusRepository,
      withConnection: db.withConnection,
      withTransaction: db.withTransaction,
      holds,
      lookupCache: shared.lookupCache,
    });
  const transferRequestService = createTransferRequestService({
    repository: deps.transferRequestRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    lookupCache: shared.lookupCache,
  });
  const employeeClearanceService = createEmployeeClearanceService({
    repository: deps.employeeClearanceRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    holds,
  });
  const projectCharterService = createProjectCharterService({
    repository: deps.projectCharterRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });
  const ideaService = createIdeaService({
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    employeeDirectory,
  });

  router.use(
    '/hr/transfer-requests',
    createTransferRequestRouter({ transferRequestService, authorize, authenticate, auditService }),
  );
  router.use(
    '/hr/personnel-record-changes',
    createPersonalStatusRoutes({ personalStatusService, authenticate, authorize, auditService }),
  );
  router.use('/ideas', createIdeaRouter({ ideaService, authenticate, authorize, auditService }));
  router.use(
    '/hr/employee-clearance',
    createEmployeeClearanceRouter({
      employeeClearanceService,
      authorize,
      authenticate,
      auditService,
    }),
  );
  router.use(
    '/projects/charters',
    createProjectCharterRouter({
      projectCharterService,
      authenticate,
      authorize,
      auditService,
    }),
  );
}
