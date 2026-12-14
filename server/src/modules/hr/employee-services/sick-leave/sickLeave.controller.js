import { sendSuccess } from '../../../../shared/responses/apiResponse.js';

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  txt: 'text/plain',
};
const mimeType = (fileName) => {
  const ext = String(fileName).split('.').pop()?.toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
};

function wrap(handler, statusCode = 200) {
  return async (req, res, next) => {
    try {
      const result = await handler(req);
      sendSuccess(res, result, statusCode);
    } catch (error) {
      next(error);
    }
  };
}

export function createSickLeaveController(service) {
  return {
    list: wrap((req) => service.list(req.auth, req.query)),

    get: wrap((req) => service.get(req.auth, req.params.headerId)),

    create: wrap((req) => service.create(req.auth, req.body, req.files), 201),

    update: wrap((req) => service.update(req.auth, req.params.headerId, req.body)),

    remove: wrap((req) => service.remove(req.auth, req.params.headerId)),

    upload: wrap((req) => service.upload(req.auth, req.params.headerId, req.files)),

    removeAttachment: wrap((req) =>
      service.removeAttachment(req.auth, req.params.headerId, req.params.attachmentId),
    ),

    downloadAttachment: async (req, res, next) => {
      try {
        const result = await service.downloadAttachment(
          req.auth,
          req.params.headerId,
          req.params.attachmentId,
        );
        const mime = mimeType(result.fileName);
        res
          .attachment(result.fileName)
          .type(mime)
          .set('X-Content-Type-Options', 'nosniff')
          .set('Cache-Control', 'private, no-store')
          .send(result.buffer);
      } catch (error) {
        next(error);
      }
    },

    employees: wrap((req) => service.employees(req.auth, req.query)),

    employee: wrap((req) => service.employee(req.auth, req.params.empNumber)),

    capabilities: wrap(() => service.capabilities()),
  };
}
