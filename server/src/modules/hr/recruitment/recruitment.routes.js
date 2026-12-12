import { createEmploymentOfferRouter } from './employment-offer/employmentOffer.routes.js';
import { createEmploymentOfferPublicRouter } from './employment-offer/employmentOfferPublic.routes.js';
import { createEmploymentOfferService } from './employment-offer/employmentOffer.service.js';
import { createInterviewAssessmentRouter } from './interview-assessment/interviewAssessment.routes.js';
import { createInterviewAssessmentService } from './interview-assessment/interviewAssessment.service.js';
import { createOrientationTrainingRouter } from './orientation-training/orientationTraining.routes.js';
import { createOrientationTrainingService } from './orientation-training/orientationTraining.service.js';
import { createProbationEvaluationRouter } from './probation-evaluation/probationEvaluation.routes.js';
import { createProbationEvaluationService } from './probation-evaluation/probationEvaluation.service.js';
import { createRequisitionRouter } from './personnel-requisition/requisition.routes.js';
import { createRequisitionService } from './personnel-requisition/requisition.service.js';
import { createDiskStorage } from '../../../shared/storage/diskStorage.js';

/** Compose the recruitment submodules without changing their public API mount paths. */
export function registerRecruitmentRoutes(router, deps, shared, countsCache) {
  const { db, authenticate, authorize, auditService, wf2Runtime } = shared;

  const employmentOfferService = createEmploymentOfferService({
    countsCache,
    lookupCache: shared.lookupCache,
    auditService,
    repository: deps.employmentOfferRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    // The offer letter is e-mailed to the candidate when HR marks it as sent.
    delivery: shared.delivery,
    acceptLinkBase: shared.acceptLinkBase ?? null,
  });
  const interviewAssessmentService = createInterviewAssessmentService({
    countsCache,
    lookupCache: shared.lookupCache,
    workflowRuntime: wf2Runtime,
    repository: deps.interviewAssessmentRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });
  const orientationTrainingService = createOrientationTrainingService({
    countsCache,
    lookupCache: shared.lookupCache,
    workflowRuntime: wf2Runtime,
    delivery: shared.delivery,
    repository: deps.orientationTrainingRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    holds: (userId, permission) => shared.authorizationService.holds(userId, permission),
  });
  const probationEvaluationService = createProbationEvaluationService({
    countsCache,
    workflowRuntime: wf2Runtime,
    repository: deps.probationEvaluationRepository,
    // New-hire journey: the orientation outcomes shown to the probation evaluator.
    orientationRepository: deps.orientationTrainingRepository,
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
    holds: (userId, permission) => shared.authorizationService.holds(userId, permission),
  });
  const requisitionService = createRequisitionService({
    workflowRuntime: wf2Runtime,
    countsCache,
    lookupCache: shared.lookupCache,
    auditService,
    repository: deps.requisitionRepository,
    storage: deps.requisitionStorage ?? createDiskStorage(),
    withConnection: db.withConnection,
    withTransaction: db.withTransaction,
  });

  // The dashboard UI composes these modules' count/list routes; it has no separate API module.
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
  // Candidate accept link (no session; token-authorised, rate limited).
  router.use(
    '/public/employment-offers',
    createEmploymentOfferPublicRouter({ employmentOfferService }),
  );
  router.use(
    '/hr/employment-offers',
    createEmploymentOfferRouter({ employmentOfferService, authorize, authenticate, auditService }),
  );
  router.use(
    '/hr/requisitions',
    createRequisitionRouter({ requisitionService, authorize, authenticate, auditService }),
  );
}
