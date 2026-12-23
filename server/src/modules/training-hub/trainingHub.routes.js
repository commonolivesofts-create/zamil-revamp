// TrainingHub inside the main API: /api/v1/training-hub/*. Every route needs the Zamil session,
// TRAINING_HUB.HUB:VIEW (deny by default) and a TrainingHub profile; writes also need the CSRF
// token. Function permissions are checked in the domain, exactly as the hub did.
import { Router } from 'express';

import { createRequireCsrfToken } from '../../middleware/csrf.js';
import { createTrainingHubActor } from './trainingHub.actor.js';
import { createTrainingHubController } from './trainingHub.controller.js';
import { toClientError } from './trainingHub.errors.js';
import { registerRequestRoutes } from './routes/requests.routes.js';
import { registerSkillsRoutes } from './routes/skills.routes.js';
import { registerTrainingRoutes } from './routes/training.routes.js';
import {
  cancelBodySchema,
  catalogQuerySchema,
  eligibilityQuerySchema,
  emptyBodySchema,
  emptyQuerySchema,
  idParams,
  markReadBodySchema,
  sessionBodySchema,
  sessionsQuerySchema,
  validate,
} from './trainingHub.validation.js';

/** Express 5 forwards rejected promises; this maps store errors to safe client errors. */
export const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    throw toClientError(error);
  }
};

export function createTrainingHubRouter({
  store,
  authenticate,
  authorize,
  authorizationService,
  auditService,
  clock,
}) {
  const router = Router();
  const controller = createTrainingHubController();
  const csrf = createRequireCsrfToken({ auditService });
  const actor = createTrainingHubActor({ store, authorizationService, clock });
  const hubAccess = [authenticate, authorize('TRAINING_HUB.HUB', 'VIEW'), actor];

  const read = (schemas = {}) => [...hubAccess, validate({ query: emptyQuerySchema, ...schemas })];
  const write = (schemas = {}) => [
    authenticate,
    csrf,
    authorize('TRAINING_HUB.HUB', 'VIEW'),
    actor,
    validate({ query: emptyQuerySchema, body: emptyBodySchema, ...schemas }),
  ];

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/me', ...read(), handle(controller.me));
  router.get('/lookups', ...read(), handle(controller.lookups));
  router.get('/notifications', ...read(), handle(controller.notifications));
  router.post(
    '/notifications/read',
    ...write({ body: markReadBodySchema }),
    handle(controller.markRead),
  );

  // Catalog & sessions. SESSIONS:MANAGE is checked in the domain for create / edit / cancel.
  router.get('/sessions', ...read({ query: sessionsQuerySchema }), handle(controller.listSessions));
  router.get('/catalog', ...read({ query: catalogQuerySchema }), handle(controller.catalog));
  router.get('/sessions/:id', ...read({ params: idParams }), handle(controller.getSession));
  router.get(
    '/sessions/:id/eligibility',
    ...read({ params: idParams, query: eligibilityQuerySchema }),
    handle(controller.sessionEligibility),
  );
  router.post('/sessions', ...write({ body: sessionBodySchema }), handle(controller.createSession));
  router.put(
    '/sessions/:id',
    ...write({ params: idParams, body: sessionBodySchema }),
    handle(controller.updateSession),
  );
  router.post(
    '/sessions/:id/cancel',
    ...write({ params: idParams, body: cancelBodySchema }),
    handle(controller.cancelSession),
  );

  // Remaining slices, one file each: requests & approvals; skills, JSM & reports; trainer,
  // exams, library, setup, audit & integration. Each gets the same guarded helpers.
  const slice = { router, read, write, handle, store, clock };
  registerRequestRoutes(slice);
  registerSkillsRoutes(slice);
  registerTrainingRoutes(slice);

  return router;
}
