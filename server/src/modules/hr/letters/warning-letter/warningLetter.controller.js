import { sendSuccess } from '../../../../shared/responses/apiResponse.js';

export function createWarningLetterController(service) {
  return {
    create: async (req, res) => sendSuccess(res, await service.create(req.body, req.auth), 201),

    list: async (req, res) => sendSuccess(res, await service.list(req.query, req.auth)),

    read: async (req, res) => sendSuccess(res, await service.read(req.params.id, req.auth)),

    update: async (req, res) =>
      sendSuccess(res, await service.update(req.params.id, req.body, req.auth)),

    remove: async (req, res) => sendSuccess(res, await service.remove(req.params.id, req.auth)),

    employees: async (req, res) => sendSuccess(res, await service.employees(req.query.q)),

    employee: async (req, res) => sendSuccess(res, await service.employee(req.params.empNo)),

    print: async (req, res) => sendSuccess(res, await service.print(req.params.id, req.auth)),
  };
}
