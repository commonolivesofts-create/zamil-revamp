import { sendSuccess } from '../../../shared/responses/apiResponse.js';

const MIME_BY_EXTENSION = {
  csv: 'text/csv',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  pdf: 'application/pdf',
  png: 'image/png',
  txt: 'text/plain',
};

const mimeType = (fileName) => {
  const extension = String(fileName).split('.').pop()?.toLowerCase();
  return MIME_BY_EXTENSION[extension] ?? 'application/octet-stream';
};

export function createMaterialDisposalController(service) {
  return {
    create: async (req, res) =>
      sendSuccess(res, await service.saveDraft(req.auth, null, req.body.draft, req.files), 201),
    update: async (req, res) =>
      sendSuccess(
        res,
        await service.saveDraft(req.auth, req.params.headerId, req.body.draft, req.files),
      ),
    attachment: async (req, res, next) => {
      try {
        const file = await service.readAttachment(
          req.auth,
          req.params.headerId,
          req.params.attachmentId,
        );
        return res
          .attachment(file.fileName)
          .type(mimeType(file.fileName))
          .set('X-Content-Type-Options', 'nosniff')
          .set('Cache-Control', 'private, no-store')
          .send(file.buffer);
      } catch (error) {
        return next(error);
      }
    },
  };
}
