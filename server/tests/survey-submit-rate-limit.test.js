import assert from 'node:assert/strict';
import express from 'express';
import test from 'node:test';
import request from 'supertest';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createSurveyReportRouter } from '../src/modules/hr/reports/survey-report/surveyReport.routes.js';

// The anonymous survey submission needs no session, so it is limited per client IP; every attempt
// counts (the limiter runs before validation), and the limit answers 429 with Retry-After.
test('anonymous survey submissions are rate limited per client IP', async () => {
  const app = express();
  app.use(express.json());
  app.use(
    '/survey',
    createSurveyReportRouter({
      surveyReportService: {
        create: async () => {
          throw new Error('not reached: the empty body fails validation');
        },
      },
      authenticate: (_req, _res, next) => next(),
      authorize: () => (_req, _res, next) => next(),
      auditService: { recordIndependently: async () => {} },
      surveyResourceKey: 'HR.SURVEY_REPORTS',
      submitRateLimit: { max: 2, windowMs: 60_000 },
    }),
  );
  app.use(errorHandler);

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const response = await request(app).post('/survey/responses').send({});
    assert.equal(response.status, 400, `attempt ${attempt} reaches validation`);
  }
  const limited = await request(app).post('/survey/responses').send({});
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error.code, 'RATE_LIMITED');
  assert.ok(Number(limited.headers['retry-after']) >= 1);
});
