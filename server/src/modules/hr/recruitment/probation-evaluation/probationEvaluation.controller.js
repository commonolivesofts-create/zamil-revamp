import { sendPaginated, sendSuccess } from '../../../../shared/responses/apiResponse.js';

export function createProbationEvaluationController({ probationEvaluationService }) {
  return {
    async counts(req, res) {
      sendSuccess(res, { counts: await probationEvaluationService.counts(req.auth, req.body) });
    },
    async list(req, res) {
      const { page, pageSize, ...filters } = req.query;
      const { total, items } = await probationEvaluationService.list(req.auth, {
        page,
        pageSize,
        ...filters,
      });
      sendPaginated(res, items, { page, limit: pageSize, total });
    },
    async get(req, res) {
      sendSuccess(res, await probationEvaluationService.get(req.auth, req.params.headerId));
    },
    async create(req, res) {
      sendSuccess(res, await probationEvaluationService.create(req.auth, req.body), 201);
    },
    async update(req, res) {
      sendSuccess(
        res,
        await probationEvaluationService.update(req.auth, req.params.headerId, req.body),
      );
    },
    async submit(req, res) {
      sendSuccess(res, await probationEvaluationService.submit(req.auth, req.params.headerId));
    },
    async remove(req, res) {
      sendSuccess(res, await probationEvaluationService.remove(req.auth, req.params.headerId));
    },
    async formTypes(_req, res) {
      sendSuccess(res, probationEvaluationService.formTypes());
    },
    async criteria(req, res) {
      sendSuccess(res, await probationEvaluationService.criteria(req.query.formType));
    },
    async employees(req, res) {
      sendSuccess(
        res,
        await probationEvaluationService.employees(req.auth, { search: req.query.search }),
      );
    },
    async requestor(req, res) {
      sendSuccess(res, await probationEvaluationService.requestor(req.auth));
    },
    async due(req, res) {
      sendSuccess(res, await probationEvaluationService.dueEvaluations(req.auth, req.query));
    },
    async newHire(req, res) {
      sendSuccess(res, await probationEvaluationService.newHireContext(req.auth, req.query.empNo));
    },
    async employeeDetails(req, res) {
      sendSuccess(
        res,
        await probationEvaluationService.employeeDetails(req.auth, req.query.empName),
      );
    },
  };
}
