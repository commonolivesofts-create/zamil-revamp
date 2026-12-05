import path from 'node:path';
import { parsePermission } from '../../modules/access-control/authorization.service.js';
import { createVisitingVisaRouter } from '../../modules/hr/letters/business-visa-letter/businessVisaLetter.routes.js';
import { createVisitingVisaService } from '../../modules/hr/letters/business-visa-letter/businessVisaLetter.service.js';
import { createBusinessVisaRequestRouter } from '../../modules/hr/letters/business-visa-request/businessVisaRequest.routes.js';
import { createBusinessVisaRequestService } from '../../modules/hr/letters/business-visa-request/businessVisaRequest.service.js';
import { createContractorEmployeeRouter } from '../../modules/hr/reports/employee-report/contractorEmployee.routes.js';
import { createContractorEmployeeService } from '../../modules/hr/reports/employee-report/contractorEmployee.service.js';
import { createEmployeeClearanceRouter } from '../../modules/hr/employee-services/employee-clearance/employeeClearance.routes.js';
import { createEmployeeClearanceService } from '../../modules/hr/employee-services/employee-clearance/employeeClearance.service.js';
import { createEmployeeOfTheMonthRouter } from '../../modules/hr/talent-management/reward-nomination/employeeOfTheMonth.routes.js';
import { createEmployeeOfTheMonthService } from '../../modules/hr/talent-management/reward-nomination/employeeOfTheMonth.service.js';
import { createEmploymentOfferRouter } from '../../modules/hr/recruitment/employment-offer/employmentOffer.routes.js';
import { createEmploymentOfferService } from '../../modules/hr/recruitment/employment-offer/employmentOffer.service.js';
import { createIdeaRouter } from '../../modules/hr/employee-services/share-an-idea/idea.routes.js';
import { createIdeaService } from '../../modules/hr/employee-services/share-an-idea/idea.service.js';
import { createInterviewAssessmentRouter } from '../../modules/hr/recruitment/interview-assessment/interviewAssessment.routes.js';
import { createInterviewAssessmentService } from '../../modules/hr/recruitment/interview-assessment/interviewAssessment.service.js';
import { createOrientationTrainingRouter } from '../../modules/hr/recruitment/orientation-training/orientationTraining.routes.js';
import { createOrientationTrainingService } from '../../modules/hr/recruitment/orientation-training/orientationTraining.service.js';
import { createPerformanceAppraisalRouter } from '../../modules/hr/talent-management/performance-appraisal/performanceAppraisal.routes.js';
import { createPerformanceAppraisalService } from '../../modules/hr/talent-management/performance-appraisal/performanceAppraisal.service.js';
import { createPeriodwiseEmployeeRouter } from '../../modules/hr/reports/employee-report/periodwiseEmployee.routes.js';
import { createPeriodwiseEmployeeService } from '../../modules/hr/reports/employee-report/periodwiseEmployee.service.js';
import { createPersonalStatusRepository } from '../../modules/hr/employee-services/personal-status-change/personalStatusChange.repository.js';
import { createPersonalStatusRoutes } from '../../modules/hr/employee-services/personal-status-change/personalStatusChange.routes.js';
import { createPersonalStatusService } from '../../modules/hr/employee-services/personal-status-change/personalStatusChange.service.js';
import { createProbationEvaluationRouter } from '../../modules/hr/recruitment/probation-evaluation/probationEvaluation.routes.js';
import { createProbationEvaluationService } from '../../modules/hr/recruitment/probation-evaluation/probationEvaluation.service.js';
import { createProjectCharterRouter } from '../../modules/hr/employee-services/project-charter/projectCharter.routes.js';
import { createProjectCharterService } from '../../modules/hr/employee-services/project-charter/projectCharter.service.js';
import { createRequisitionRouter } from '../../modules/hr/recruitment/personnel-requisition/requisition.routes.js';
import { createRequisitionService } from '../../modules/hr/recruitment/personnel-requisition/requisition.service.js';
import { createSalaryCertificateRoutes } from '../../modules/hr/letters/salary-certificate/salaryCertificateAr.routes.js';
import { createSalaryCertificateService } from '../../modules/hr/letters/salary-certificate/salaryCertificateAr.service.js';
import { createSalaryCertificateEnglishRoutes } from '../../modules/hr/letters/salary-certificate/salaryCertificateEnglish.routes.js';
import { createSalaryCertificateEnglishService } from '../../modules/hr/letters/salary-certificate/salaryCertificateEnglish.service.js';
import { createSickLeaveRouter } from '../../modules/hr/employee-services/sick-leave/sickLeave.routes.js';
import { createSickLeaveService } from '../../modules/hr/employee-services/sick-leave/sickLeave.service.js';
import { createSurveyReportRouter } from '../../modules/hr/reports/survey-report/surveyReport.routes.js';
import { createSurveyReportService } from '../../modules/hr/reports/survey-report/surveyReport.service.js';
import { createTouristVisaRoutes } from '../../modules/hr/letters/tourist-visa-letter/touristVisaLetter.routes.js';
import { createTouristVisaService } from '../../modules/hr/letters/tourist-visa-letter/touristVisaLetter.service.js';
import { createTransferRequestRouter } from '../../modules/hr/employee-services/transfer-request/transferRequest.routes.js';
import { createTransferRequestService } from '../../modules/hr/employee-services/transfer-request/transferRequest.service.js';
import { createWarningLetterRoutes } from '../../modules/hr/letters/warning-letter/warningLetter.routes.js';
import { createWarningLetterService } from '../../modules/hr/letters/warning-letter/warningLetter.service.js';
import { createTtlCache } from '../../shared/cache/ttlCache.js';
import { ATTACHMENTS_DIR, createDiskStorage } from '../../shared/storage/diskStorage.js';

/**
 * Composes and mounts all HR domain modules and reports under /api/v1.
 * All existing mount paths and dependency-injection seams are preserved.
 */
export function registerHrRoutes(router, appConfig, deps, shared) {
  const { db, authenticate, authorize, auditService, authorizationService, wf2Runtime } = shared;
  const holds = (userId, permission) => authorizationService.holds(userId, permission);

  // One per-process cache of dashboard counts, shared by the modules; keys carry module and user.
  const countsCache =
    deps.countsCache ??
    createTtlCache({
      ttlMs: appConfig.dashboard?.countsCacheTtlMs ?? 0,
      maxEntries: appConfig.dashboard?.countsCacheMaxEntries ?? 1,
    });

  const probationEvaluationService = createProbationEvaluationService({
    countsCache,
    repository: deps.probationEvaluationRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    holds,
  });

  const orientationTrainingService = createOrientationTrainingService({
    countsCache,
    repository: deps.orientationTrainingRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    holds,
  });

  const periodwiseEmployeeService = createPeriodwiseEmployeeService({
    repository: deps.periodwiseEmployeeRepository,
    withConnection: db.withConnection,
    ...(deps.periodwiseToday ? { today: deps.periodwiseToday } : {}),
  });

  const contractorEmployeeService = createContractorEmployeeService({
    repository: deps.contractorEmployeeRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });

  const employmentOfferService = createEmploymentOfferService({
    countsCache,
    auditService,
    repository: deps.employmentOfferRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });

  const interviewAssessmentService = createInterviewAssessmentService({
    countsCache,
    // No form code of its own: V2's generic connection writes its STATUS once it is live.
    workflowRuntime: wf2Runtime,
    repository: deps.interviewAssessmentRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });

  const requisitionService = createRequisitionService({
    workflowRuntime: wf2Runtime,
    countsCache,
    auditService,
    repository: deps.requisitionRepository,
    // Physical attachment files land on local disk (README §6); tests inject a memory double.
    storage: deps.requisitionStorage ?? createDiskStorage(),
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });

  const personalStatusRepository =
    deps.personalStatusRepository ?? createPersonalStatusRepository();
  const personalStatusService =
    deps.personalStatusService ??
    createPersonalStatusService({
      repository: personalStatusRepository,
      withConnection: db.withConnection,
      withTransaction: db.withTransaction,
      holds,
    });

  const transferRequestService = createTransferRequestService({
    repository: deps.transferRequestRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });

  const performanceAppraisalService = createPerformanceAppraisalService({
    countsCache,
    repository: deps.performanceAppraisalRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });

  const employeeOfTheMonthService = createEmployeeOfTheMonthService({
    countsCache,
    repository: deps.employeeOfTheMonthRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });

  const sickLeaveService = createSickLeaveService({
    repository: deps.sickLeaveRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    storage: deps.sickLeaveStorage ?? createDiskStorage(),
    // HR visibility must be verified through RBAC.
    hrCheck:
      deps.sickLeaveHrCheck ??
      (async (actor) => {
        const key = appConfig.sickLeave?.hrResourceKey;
        if (!key) return false;
        const permission = parsePermission(key, appConfig.sickLeave?.hrAction ?? 'VIEW');
        return authorizationService.holds(actor.userId, permission);
      }),
  });

  const employeeClearanceService = createEmployeeClearanceService({
    repository: deps.employeeClearanceRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    holds,
  });

  router.use(
    '/hr/interview-assessments',
    createInterviewAssessmentRouter({
      interviewAssessmentService,
      authorize,
      authenticate,
      auditService,
    }),
  );

  router.use(
    '/hr/probation-evaluations',
    createProbationEvaluationRouter({
      probationEvaluationService,
      authorize,
      authenticate,
      auditService,
    }),
  );

  router.use(
    '/hr/orientation-trainings',
    createOrientationTrainingRouter({
      orientationTrainingService,
      authorize,
      authenticate,
      auditService,
    }),
  );

  router.use(
    '/hr/reports/periodwise-employees',
    createPeriodwiseEmployeeRouter({ periodwiseEmployeeService, authorize, authenticate }),
  );

  router.use(
    '/hr',
    createContractorEmployeeRouter({
      contractorEmployeeService,
      authorize,
      authenticate,
      auditService,
    }),
  );

  router.use(
    '/hr/employment-offers',
    createEmploymentOfferRouter({
      employmentOfferService,
      authorize,
      authenticate,
      auditService,
    }),
  );

  router.use(
    '/hr/requisitions',
    createRequisitionRouter({
      requisitionService,
      authorize,
      authenticate,
      auditService,
    }),
  );

  router.use(
    '/hr/transfer-requests',
    createTransferRequestRouter({ transferRequestService, authorize, authenticate, auditService }),
  );

  router.use(
    '/hr/performance-appraisals',
    createPerformanceAppraisalRouter({
      performanceAppraisalService,
      authorize,
      authenticate,
      auditService,
    }),
  );

  router.use(
    '/hr/personnel-record-changes',
    createPersonalStatusRoutes({
      personalStatusService,
      authenticate,
      authorize,
      auditService,
    }),
  );

  router.use(
    '/hr/employee-of-the-month',
    createEmployeeOfTheMonthRouter({
      service: employeeOfTheMonthService,
      authorize,
      authenticate,
      auditService,
    }),
  );

  router.use(
    '/ideas',
    createIdeaRouter({
      ideaService: createIdeaService({
        withConnection: db.withConnection,
        withTransaction: db.withTransaction,
      }),
      authenticate,
      authorize,
      auditService,
    }),
  );

  router.use(
    '/hr/sick-leave',
    createSickLeaveRouter({
      service: sickLeaveService,
      authenticate,
      authorize,
      auditService,
    }),
  );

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
    '/survey',
    createSurveyReportRouter({
      surveyReportService:
        deps.surveyReportService ??
        createSurveyReportService({
          repository: deps.surveyReportRepository,
          withConnection: db.withConnection,
          withTransaction: db.withTransaction,
        }),
      authenticate,
      authorize,
      auditService,
      surveyResourceKey: deps.surveyResourceKey ?? 'HR.SURVEY_REPORTS',
    }),
  );

  router.use(
    '/projects/charters',
    createProjectCharterRouter({
      projectCharterService: createProjectCharterService({
        repository: deps.projectCharterRepository,
        withConnection: db.withConnection,
        withTransaction: db.withTransaction,
      }),
      authenticate,
      authorize,
      auditService,
    }),
  );

  router.use(
    '/salary-certificates-ar',
    createSalaryCertificateRoutes({
      service:
        deps.salaryCertificateService ??
        createSalaryCertificateService({
          withConnection: db.withConnection,
          withTransaction: db.withTransaction,
          repository: deps.salaryCertificateRepository,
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
        }),
      authenticate,
      authorize,
      auditService,
    }),
  );

  router.use(
    '/hr/warning-letters',
    createWarningLetterRoutes({
      service: createWarningLetterService(),
      authenticate,
      authorize,
      auditService,
    }),
  );
}
