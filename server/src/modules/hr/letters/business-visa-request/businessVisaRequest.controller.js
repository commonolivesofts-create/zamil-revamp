import { sendSuccess } from '../../../../shared/responses/apiResponse.js';

export function createBusinessVisaRequestController(service) {
  return {
    options: async (_req, res) => sendSuccess(res, service.options()),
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
  };
}
