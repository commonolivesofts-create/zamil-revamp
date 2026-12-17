import { Router } from 'express';
import multer from 'multer';
import { AppError } from '../../shared/errors/AppError.js';
import { sendSuccess } from '../../shared/responses/apiResponse.js';
import { createRequireCsrfToken } from '../../middleware/csrf.js';
import { createRequireMfaChallenge, requireMfaAvailable } from '../../middleware/mfaChallenge.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import { createAuthController } from './auth.controller.js';
import { createAccountLockoutService } from './accountLockout.service.js';
import { createRecoveryController } from './recovery.controller.js';
import {
  emptyBodySchema,
  emptyQuerySchema,
  loginSchema,
  mfaCodeSchema,
  mfaRecoveryConfirmSchema,
  mfaRecoveryStartSchema,
  passwordChangeSchema,
  passwordTokenSchema,
  profileImageQuerySchema,
  recoveryRequestSchema,
  unlockAccountBodySchema,
  unlockUserParamsSchema,
} from './auth.validation.js';

/**
 * Authentication routes, mounted at /api/v1/auth. State-changing routes are additionally covered
 * by the API router's origin check.
 */
export function createAuthRouter({
  authService,
  sessionService,
  mfaService,
  auditService,
  recoveryService,
  authenticate,
  authConfig,
  profileImageService,
  accountLockoutService = createAccountLockoutService(),
}) {
  const controller = createAuthController({
    authService,
    sessionService,
    mfaService,
    cookieConfig: authConfig.cookie,
    mfaCookieName: authConfig.mfa.cookieName,
  });
  const loginRateLimit = createRateLimiter(authConfig.loginRateLimit);
  const mfaRateLimit = createRateLimiter(authConfig.loginRateLimit);
  // Anonymous recovery endpoints use a stricter per-client limit than login.
  const recoveryRateLimit = createRateLimiter(
    authConfig.recoveryRateLimit ?? authConfig.loginRateLimit,
  );
  const recovery = createRecoveryController({ recoveryService, cookieConfig: authConfig.cookie });
  const requireCsrfToken = createRequireCsrfToken({ auditService });
  const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  });
  const receiveProfileImage = (req, res, next) =>
    imageUpload.single('profileImage')(req, res, (error) =>
      error ? next(new AppError(400, 'VALIDATION_ERROR', 'Invalid profile image upload')) : next(),
    );
  const requireMfaChallenge = createRequireMfaChallenge({ cookieName: authConfig.mfa.cookieName });
  const mfaGuards = [mfaRateLimit, requireMfaAvailable(Boolean(mfaService)), requireMfaChallenge];
  const router = Router();

  // Authentication responses carry identity, CSRF and enrollment material; never cache them.
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get(
    '/password/policy',
    validate({ query: emptyQuerySchema }),
    controller.getPasswordPolicy,
  );
  router.post(
    '/login',
    loginRateLimit,
    validate({ query: emptyQuerySchema, body: loginSchema }),
    controller.login,
  );
  router.post(
    '/mfa/enrollment',
    ...mfaGuards,
    validate({ query: emptyQuerySchema, body: emptyBodySchema }),
    controller.startMfaEnrollment,
  );
  router.post(
    '/mfa/enrollment/confirm',
    ...mfaGuards,
    validate({ query: emptyQuerySchema, body: mfaCodeSchema }),
    controller.confirmMfaEnrollment,
  );
  router.post(
    '/mfa/verify',
    ...mfaGuards,
    validate({ query: emptyQuerySchema, body: mfaCodeSchema }),
    controller.verifyMfa,
  );
  // Authenticator replacement: authenticated session + CSRF; the service also requires MFA
  // verified on this session within the last 5 minutes.
  const replacementGuards = [
    mfaRateLimit,
    requireMfaAvailable(Boolean(mfaService)),
    authenticate,
    requireCsrfToken,
  ];
  router.post(
    '/mfa/replacement',
    ...replacementGuards,
    validate({ query: emptyQuerySchema, body: emptyBodySchema }),
    controller.startMfaReplacement,
  );
  router.post(
    '/mfa/replacement/confirm',
    ...replacementGuards,
    validate({ query: emptyQuerySchema, body: mfaCodeSchema }),
    controller.confirmMfaReplacement,
  );
  // Recovery (docs/07 §4–§5). Tokens arrive only in request bodies; responses never contain them.
  router.post(
    '/recovery/request',
    recoveryRateLimit,
    validate({ query: emptyQuerySchema, body: recoveryRequestSchema }),
    recovery.requestRecovery,
  );
  router.post(
    '/password/setup',
    recoveryRateLimit,
    validate({ query: emptyQuerySchema, body: passwordTokenSchema }),
    recovery.completeSetup,
  );
  router.post(
    '/password/reset',
    recoveryRateLimit,
    validate({ query: emptyQuerySchema, body: passwordTokenSchema }),
    recovery.completeReset,
  );
  router.post(
    '/mfa/recovery/start',
    recoveryRateLimit,
    validate({ query: emptyQuerySchema, body: mfaRecoveryStartSchema }),
    recovery.startMfaRecovery,
  );
  router.post(
    '/mfa/recovery/confirm',
    recoveryRateLimit,
    validate({ query: emptyQuerySchema, body: mfaRecoveryConfirmSchema }),
    recovery.confirmMfaRecovery,
  );
  router.post(
    '/password/change',
    recoveryRateLimit,
    authenticate,
    requireCsrfToken,
    validate({ query: emptyQuerySchema, body: passwordChangeSchema }),
    recovery.changePassword,
  );
  router.get('/me', authenticate, validate({ query: emptyQuerySchema }), controller.getCurrentUser);
  router.get(
    '/me/profile-image',
    authenticate,
    validate({ query: profileImageQuerySchema }),
    async (req, res) => {
      const version = await profileImageService.getVersion(req.auth.userId);
      if (!version) {
        return res.set('Cache-Control', 'private, no-store').status(404).end();
      }
      res.set('Cache-Control', 'private, no-cache, must-revalidate').set('ETag', `"${version}"`);
      if (req.fresh) return res.status(304).end();

      const image = await profileImageService.get(req.auth.userId);
      if (!image) return res.status(404).end();
      res.type(image.mimeType).set('X-Content-Type-Options', 'nosniff').end(image.data);
    },
  );
  router.put(
    '/me/profile-image',
    authenticate,
    requireCsrfToken,
    receiveProfileImage,
    async (req, res) => {
      await profileImageService.save(req.auth.userId, req.file);
      res.status(204).end();
    },
  );
  router.delete(
    '/me/profile-image',
    authenticate,
    requireCsrfToken,
    validate({ query: emptyQuerySchema }),
    async (req, res) => {
      await profileImageService.remove(req.auth.userId);
      res.status(204).end();
    },
  );
  router.get('/csrf', authenticate, validate({ query: emptyQuerySchema }), controller.getCsrfToken);
  router.post(
    '/session/keepalive',
    validate({ query: emptyQuerySchema, body: emptyBodySchema }),
    authenticate,
    requireCsrfToken,
    controller.keepalive,
  );
  router.post(
    '/logout',
    authenticate,
    requireCsrfToken,
    validate({ query: emptyQuerySchema, body: emptyBodySchema }),
    controller.logout,
  );

  router.get(
    '/lockouts',
    authenticate,
    validate({ query: emptyQuerySchema }),
    async (req, res) => {
      const items = await accountLockoutService.listLockedAccounts(
        req.auth.userId,
        req.auth.employeeNumber,
      );
      sendSuccess(res, { items });
    },
  );

  router.post(
    '/lockouts/:userId/unlock',
    authenticate,
    requireCsrfToken,
    validate({
      params: unlockUserParamsSchema,
      query: emptyQuerySchema,
      body: unlockAccountBodySchema,
    }),
    async (req, res) => {
      const result = await accountLockoutService.unlockAccount({
        targetUserId: req.params.userId,
        actorUserId: req.auth.userId,
        actorEmployeeNumber: req.auth.employeeNumber,
        reason: req.body.reason,
        context: {
          requestId: req.id,
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        },
      });
      sendSuccess(res, result);
    },
  );

  return router;
}
