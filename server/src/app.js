import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import { config } from './config/index.js';
import { checkDatabaseReadiness } from './database/oracle.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requestAbortMiddleware } from './middleware/requestAbort.js';
import { requestId } from './middleware/requestId.js';
import { createApiRouter } from './routes/api.routes.js';
import { createDocsRouter } from './routes/docs.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { httpLogger } from './shared/logger/index.js';

// Auth responses carry the session-bound CSRF token next to request-influenced data, so they are
// never compressed (BREACH). Everything else of 1 KB or more is, unless the client opts out.
const UNCOMPRESSED = /^\/api\/v1\/auth(\/|$)/;
export const compressionFilter = (req, res) =>
  !UNCOMPRESSED.test(req.path) && compression.filter(req, res);
const compressResponses = compression({ threshold: 1024, filter: compressionFilter });

/**
 * Builds the Express application without binding a port, so it can be started
 * by server.js or exercised directly by Supertest. `api` passes test doubles to the /api/v1
 * router (see routes/api.routes.js).
 */
export function createApp(
  appConfig = config,
  { checkReadiness = checkDatabaseReadiness, api = {} } = {},
) {
  const app = express();

  app.set('trust proxy', appConfig.http.trustProxyHops);

  app.use(requestId);
  app.use(httpLogger);
  app.use(requestAbortMiddleware);
  // HTTPS is enforced at the gateway (plus HSTS). upgrade-insecure-requests would only break
  // Swagger UI assets when developers reach it over plain HTTP by host/IP.
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  if (appConfig.http.compression) app.use(compressResponses);
  app.use(express.json({ limit: appConfig.http.bodyLimit }));

  app.use(createHealthRouter({ checkReadiness, cacheMs: appConfig.health.readyCacheMs }));
  if (appConfig.apiDocs.enabled) app.use(createDocsRouter());
  app.use('/api/v1', createApiRouter(appConfig, api));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
