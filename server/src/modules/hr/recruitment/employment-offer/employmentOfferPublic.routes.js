import Joi from 'joi';
import { Router } from 'express';
import { createRateLimiter } from '../../../../middleware/rateLimit.js';
import { validate } from '../../../../middleware/validate.js';
import { sendSuccess } from '../../../../shared/responses/apiResponse.js';

/*
 * The candidate's accept link from the offer e-mail. No session: the random token in the URL is
 * the only credential (only its SHA-256 is stored). Rate limited per IP; responses are never
 * cached. The API router's origin check still applies to the POST.
 */
// The token travels in the POST body (never in a URL path or query), so it stays out of logs.
const tokenBody = Joi.object({
  token: Joi.string()
    .pattern(/^[A-Za-z0-9_-]{43}$/)
    .required(),
});
const empty = Joi.object({});

export function createEmploymentOfferPublicRouter({ employmentOfferService, rateLimit }) {
  const router = Router();
  const limit = createRateLimiter(rateLimit ?? { max: 30, windowMs: 15 * 60 * 1000 });
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });
  router.post('/view', limit, validate({ query: empty, body: tokenBody }), async (req, res) => {
    sendSuccess(res, await employmentOfferService.publicOffer(req.body.token));
  });
  router.post('/accept', limit, validate({ query: empty, body: tokenBody }), async (req, res) => {
    sendSuccess(res, await employmentOfferService.publicAccept(req.body.token));
  });
  return router;
}
