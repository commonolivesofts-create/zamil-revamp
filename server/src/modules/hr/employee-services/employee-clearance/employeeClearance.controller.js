import { sendSuccess } from '../../../../shared/responses/apiResponse.js';

export function createEmployeeClearanceController({ employeeClearanceService: service }) {
  return {
    list: async (req, res) => sendSuccess(res, await service.list(req.auth, req.query)),

    get: async (req, res) => sendSuccess(res, await service.get(req.auth, req.params.headerId)),

    create: async (req, res) => sendSuccess(res, await service.create(req.auth, req.body), 201),

    update: async (req, res) =>
      sendSuccess(res, await service.update(req.auth, req.params.headerId, req.body)),

    remove: async (req, res) =>
      sendSuccess(res, await service.remove(req.auth, req.params.headerId)),

    employees: async (req, res) => sendSuccess(res, await service.employees(req.auth, req.query)),

    employee: async (req, res) =>
      sendSuccess(res, await service.employee(req.auth, req.params.empNo)),

    approvers: async (req, res) =>
      sendSuccess(res, await service.approvers(req.auth, req.query.section)),

    computerDestinations: async (req, res) =>
      sendSuccess(res, await service.computerDestinations(req.auth)),
  };
}
