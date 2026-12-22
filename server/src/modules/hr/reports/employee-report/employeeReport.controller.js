import { sendPaginated, sendSuccess } from '../../../../shared/responses/apiResponse.js';

export function createEmployeeReportController({ employeeReportService }) {
  return {
    async report(req, res) {
      const { items, total, summary } = await employeeReportService.report(req.query);
      // The summary describes the whole scope, so it travels inside data next to this page's rows.
      sendPaginated(
        res,
        { rows: items, summary },
        { page: req.query.page, limit: req.query.pageSize, total },
      );
    },
    async departments(_req, res) {
      sendSuccess(res, await employeeReportService.departments());
    },
  };
}
