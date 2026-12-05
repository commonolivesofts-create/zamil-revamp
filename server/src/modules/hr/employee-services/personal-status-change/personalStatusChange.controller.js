import { sendSuccess } from '../../../../shared/responses/apiResponse.js';

export const createPersonalStatusController = (service) => ({
  create: async (req, res) => sendSuccess(res, await service.create(req.body, req.auth), 201),

  read: async (req, res) => sendSuccess(res, await service.read(req.params.headerId, req.auth)),

  update: async (req, res) =>
    sendSuccess(res, await service.update(req.params.headerId, req.body, req.auth)),

  remove: async (req, res) => sendSuccess(res, await service.delete(req.params.headerId, req.auth)),

  list: async (req, res) => sendSuccess(res, await service.list(req.query, req.auth)),

  employees: async (req, res) => sendSuccess(res, await service.employees(req.query.search)),

  positions: async (_req, res) => sendSuccess(res, await service.positions()),

  autoFill: async (req, res) => sendSuccess(res, await service.autoFill(req.params.empNo)),
});
