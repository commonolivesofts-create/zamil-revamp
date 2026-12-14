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

export function createBusinessVisaRequestController(service) {
  return {
    options: async (_req, res) => sendSuccess(res, await service.options()),
    list: async (req, res) => sendSuccess(res, await service.list(req.auth, req.query)),
    get: async (req, res) => sendSuccess(res, await service.get(req.auth, req.params.id)),
    create: async (req, res) => sendSuccess(res, await service.create(req.auth, req.body), 201),
    update: async (req, res) =>
      sendSuccess(res, await service.update(req.auth, req.params.id, req.body)),
    remove: async (req, res) => sendSuccess(res, await service.remove(req.auth, req.params.id)),
    addDocument: async (req, res) =>
      sendSuccess(
        res,
        await service.addDocument(req.auth, req.params.id, req.file, req.body.name),
        201,
      ),
    removeDocument: async (req, res) =>
      sendSuccess(res, await service.removeDocument(req.auth, req.params.id, req.params.lineId)),
    downloadDocument: async (req, res, next) => {
      try {
        const result = await service.downloadDocument(req.auth, req.params.id, req.params.lineId);
        res
          .attachment(result.fileName)
          .type(mimeType(result.fileName))
          .set('X-Content-Type-Options', 'nosniff')
          .set('Cache-Control', 'private, no-store')
          .send(result.buffer);
      } catch (error) {
        next(error);
      }
    },
  };
}
