import { sendSuccess } from '../../../../shared/responses/apiResponse.js';

export function createTouristVisaController(service) {
  return {
    create: async (req, res) => sendSuccess(res, await service.create(req.body, req.auth), 201),

    read: async (req, res) => sendSuccess(res, await service.read(req.params.uuid, req.auth)),

    update: async (req, res) =>
      sendSuccess(res, await service.update(req.params.uuid, req.body, req.auth)),

    remove: async (req, res) => sendSuccess(res, await service.remove(req.params.uuid, req.auth)),

    list: async (req, res) => sendSuccess(res, await service.list(req.query, req.auth)),

    countries: async (_req, res) => sendSuccess(res, await service.countries()),

    country: async (req, res) => sendSuccess(res, await service.country(req.params.country)),

    employees: async (req, res) => sendSuccess(res, await service.employees(req.query.q)),

    employee: async (req, res) => sendSuccess(res, await service.employee(req.params.empNo)),

    approvers: async (_req, res) => sendSuccess(res, await service.approvers()),

    print: async (req, res) => sendSuccess(res, await service.print(req.params.uuid, req.auth)),
  };
}
