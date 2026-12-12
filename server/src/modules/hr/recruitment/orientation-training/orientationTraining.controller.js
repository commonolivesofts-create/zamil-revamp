import { sendPaginated, sendSuccess } from '../../../../shared/responses/apiResponse.js';

export function createOrientationTrainingController({ orientationTrainingService }) {
  return {
    async counts(req, res) {
      sendSuccess(res, { counts: await orientationTrainingService.counts(req.auth, req.body) });
    },
    async list(req, res) {
      const { page, pageSize, ...filters } = req.query;
      const result = await orientationTrainingService.list(req.auth, {
        page,
        pageSize,
        ...filters,
      });
      sendPaginated(res, result.items, { page, limit: pageSize, total: result.total });
    },
    async get(req, res) {
      sendSuccess(
        res,
        await orientationTrainingService.get(req.auth, req.params.headerId, req.query.flag),
      );
    },
    async myActivities(req, res) {
      sendSuccess(res, await orientationTrainingService.myActivities(req.auth, req.query));
    },
    async recordActivityOutcome(req, res) {
      const { headerId, lineId } = req.params;
      sendSuccess(
        res,
        await orientationTrainingService.recordActivityOutcome(
          req.auth,
          headerId,
          lineId,
          req.body,
        ),
      );
    },
    async rescheduleActivity(req, res) {
      const { headerId, lineId } = req.params;
      sendSuccess(
        res,
        await orientationTrainingService.rescheduleActivity(req.auth, headerId, lineId, req.body),
      );
    },
    async activityTrainers(req, res) {
      sendSuccess(res, await orientationTrainingService.activityTrainers(req.auth));
    },
    async delegateActivity(req, res) {
      const { headerId, lineId } = req.params;
      sendSuccess(
        res,
        await orientationTrainingService.delegateActivity(req.auth, headerId, lineId, req.body),
      );
    },
    async submit(req, res) {
      sendSuccess(
        res,
        await orientationTrainingService.submit(req.auth, req.params.headerId, req.query.flag),
      );
    },
    async create(req, res) {
      sendSuccess(res, await orientationTrainingService.create(req.auth, req.body), 201);
    },
    async update(req, res) {
      sendSuccess(
        res,
        await orientationTrainingService.update(
          req.auth,
          req.params.headerId,
          req.body,
          req.query.flag,
        ),
      );
    },
    async remove(req, res) {
      sendSuccess(
        res,
        await orientationTrainingService.remove(req.auth, req.params.headerId, req.query.flag),
      );
    },
    async removeLine(req, res) {
      sendSuccess(
        res,
        await orientationTrainingService.removeLine(
          req.auth,
          req.params.headerId,
          req.params.lineId,
          req.query.flag,
        ),
      );
    },
    async flag(req, res) {
      sendSuccess(res, await orientationTrainingService.flag(req.query.empNo));
    },
    async employees(req, res) {
      sendSuccess(res, await orientationTrainingService.employees(req.auth, req.query.search));
    },
    async managers(_req, res) {
      sendSuccess(res, await orientationTrainingService.managers());
    },
    async employeeDetails(req, res) {
      sendSuccess(res, await orientationTrainingService.employeeDetails(req.auth, req.query.empNo));
    },
    async skills(req, res) {
      sendSuccess(res, orientationTrainingService.skills(req.query.empType));
    },
  };
}
