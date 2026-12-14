import assert from 'node:assert/strict';
import express from 'express';
import { describe, it } from 'node:test';
import request from 'supertest';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createSickLeaveController } from '../src/modules/hr/employee-services/sick-leave/sickLeave.controller.js';
import { createBusinessVisaRequestController } from '../src/modules/hr/letters/business-visa-request/businessVisaRequest.controller.js';
import { createRequisitionController } from '../src/modules/hr/recruitment/personnel-requisition/requisition.controller.js';

const fileName = 'review "report"\r\nX-Injected-Header: yes.pdf';
const buffer = Buffer.from('%PDF-1.4 safe test fixture');

function appFor(handler) {
  const app = express();
  app.get('/', (req, res, next) => handler(req, res, next));
  app.use(errorHandler);
  return app;
}

describe('protected document download headers', () => {
  const controllers = [
    [
      'Sick Leave',
      createSickLeaveController({
        downloadAttachment: async () => ({ fileName, buffer }),
      }).downloadAttachment,
    ],
    [
      'Business Visa',
      createBusinessVisaRequestController({
        downloadDocument: async () => ({ fileName, buffer }),
      }).downloadDocument,
    ],
    [
      'Personnel Requisition',
      createRequisitionController({
        requisitionService: {
          downloadAttachment: async () => ({ fileName, buffer }),
        },
      }).downloadAttachment,
    ],
  ];

  for (const [name, handler] of controllers) {
    it(`${name} encodes the filename and prevents browser sniffing and caching`, async () => {
      const response = await request(appFor(handler)).get('/');

      assert.equal(response.status, 200);
      assert.match(response.headers['content-disposition'], /^attachment;/);
      assert.equal(response.headers['x-injected-header'], undefined);
      assert.equal(response.headers['x-content-type-options'], 'nosniff');
      assert.equal(response.headers['cache-control'], 'private, no-store');
      assert.match(response.headers['content-disposition'], /filename=/i);
      assert.equal(response.headers['content-type'], 'application/pdf');
      assert.deepEqual(response.body, buffer);
    });
  }
});
