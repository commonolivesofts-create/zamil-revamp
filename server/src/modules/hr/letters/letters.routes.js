import path from 'node:path';
import { parsePermission } from '../../access-control/authorization.service.js';
import { createVisitingVisaRouter } from './business-visa-letter/businessVisaLetter.routes.js';
import { createVisitingVisaService } from './business-visa-letter/businessVisaLetter.service.js';
import { createBusinessVisaRequestRouter } from './business-visa-request/businessVisaRequest.routes.js';
import { createBusinessVisaRequestService } from './business-visa-request/businessVisaRequest.service.js';
import { createSalaryCertificateRoutes } from './salary-certificate/salaryCertificateAr.routes.js';
import { createSalaryCertificateService } from './salary-certificate/salaryCertificateAr.service.js';
import { createSalaryCertificateEnglishRoutes } from './salary-certificate/salaryCertificateEnglish.routes.js';
import { createSalaryCertificateEnglishService } from './salary-certificate/salaryCertificateEnglish.service.js';
import { createTouristVisaRoutes } from './tourist-visa-letter/touristVisaLetter.routes.js';
import { createTouristVisaService } from './tourist-visa-letter/touristVisaLetter.service.js';
import { createWarningLetterRoutes } from './warning-letter/warningLetter.routes.js';
import { createWarningLetterService } from './warning-letter/warningLetter.service.js';
import { ATTACHMENTS_DIR, createDiskStorage } from '../../../shared/storage/diskStorage.js';

/** Compose HR letter features under their existing API paths. */
export function registerHrLetterRoutes(router, deps, shared) {
  const { db, authenticate, authorize, auditService, authorizationService, appConfig } = shared;
  const hrCheck =
    deps.hrLettersHrCheck ??
    (async (actor) => {
      const key = appConfig?.sickLeave?.hrResourceKey;
      if (!key || !authorizationService) return false;
      const permission = parsePermission(key, appConfig?.sickLeave?.hrAction ?? 'VIEW');
      return authorizationService.holds(actor.userId, permission);
    });

  router.use(
    '/salary-certificates-ar',
    createSalaryCertificateRoutes({
      service:
        deps.salaryCertificateService ??
        createSalaryCertificateService({
          withConnection: db.withConnection,
          withTransaction: db.withTransaction,
          repository: deps.salaryCertificateRepository,
          hrCheck,
        }),
      authenticate,
      authorize,
      auditService,
    }),
  );
  router.use(
    '/hr/business-visa-letters',
    createVisitingVisaRouter({
      service: createVisitingVisaService({
        withConnection: db.withConnection,
        withTransaction: db.withTransaction,
        lookupCache: shared.lookupCache,
      }),
      authorize,
      authenticate,
      auditService,
    }),
  );
  router.use(
    '/hr/business-visa-requests',
    createBusinessVisaRequestRouter({
      service:
        deps.businessVisaRequestService ??
        createBusinessVisaRequestService({
          repository: deps.businessVisaRequestRepository,
          withConnection: db.withConnection,
          withTransaction: db.withTransaction,
          storage:
            deps.businessVisaRequestStorage ??
            createDiskStorage({ dir: path.join(ATTACHMENTS_DIR, 'business-visa-requests') }),
          lookupCache: shared.lookupCache,
          hrCheck,
        }),
      authenticate,
      authorize,
      auditService,
    }),
  );
  router.use(
    '/hr/tourist-visa-letters',
    createTouristVisaRoutes({
      service:
        deps.touristVisaService ??
        createTouristVisaService({
          repository: deps.touristVisaRepository,
          withConnection: db.withConnection,
          withTransaction: db.withTransaction,
          lookupCache: shared.lookupCache,
          hrCheck,
        }),
      authorize,
      authenticate,
      auditService,
    }),
  );
  router.use(
    '/salary-certificates',
    createSalaryCertificateEnglishRoutes({
      service:
        deps.salaryCertificateEnglishService ??
        createSalaryCertificateEnglishService({
          withConnection: db.withConnection,
          withTransaction: db.withTransaction,
          repository: deps.salaryCertificateEnglishRepository,
          hrCheck,
        }),
      authenticate,
      authorize,
      auditService,
    }),
  );
  router.use(
    '/hr/warning-letters',
    createWarningLetterRoutes({
      service: createWarningLetterService({ hrCheck }),
      authenticate,
      authorize,
      auditService,
    }),
  );
}
