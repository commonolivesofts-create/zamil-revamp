import { sendSuccess } from '../../shared/responses/apiResponse.js';

export function createTechnicalController(service) {
  return {
    lookups: async (_req, res) => sendSuccess(res, await service.lookups()),
    list: async (req, res) => sendSuccess(res, await service.list(req.query)),
    get: async (req, res) => sendSuccess(res, await service.get(req.auth, req.params.id)),
    create: async (req, res) => sendSuccess(res, await service.create(req.auth, req.body), 201),
    update: async (req, res) =>
      sendSuccess(res, await service.update(req.auth, req.params.id, req.body)),
    submit: async (req, res) => sendSuccess(res, await service.submit(req.auth, req.params.id)),
    revise: async (req, res) =>
      sendSuccess(res, await service.revise(req.auth, req.params.id), 201),
    saveConsumption: async (req, res) =>
      sendSuccess(res, await service.saveConsumption(req.auth, req.params.id, req.body.rows)),
    addFile: async (req, res) =>
      sendSuccess(res, await service.addFile(req.auth, req.params.id, req.file, req.body), 201),
    removeFile: async (req, res) =>
      sendSuccess(res, await service.removeFile(req.auth, req.params.id, req.params.fileId)),
    async downloadFile(req, res) {
      const { fileName, buffer } = await service.getFile(req.params.id, req.params.fileId);
      res
        // Always a download, never shown inline; the type follows the file name.
        .attachment(fileName)
        .set('X-Content-Type-Options', 'nosniff')
        .set('Cache-Control', 'private, no-store')
        .send(buffer);
    },
  };
}
