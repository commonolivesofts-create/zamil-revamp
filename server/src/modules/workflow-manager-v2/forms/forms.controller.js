import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';

/** HTTP adapter for the V2 form registry; rules live in forms.service.js. */
export function createFormsController({ formsService: service }) {
  return {
    async listForms(req, res) {
      const { page, pageSize } = req.query;
      const { total, items } = await service.listForms(req.query);
      sendPaginated(res, items, { page, limit: pageSize, total });
    },
    async getForm(req, res) {
      sendSuccess(res, await service.getForm(req.params.formId));
    },
    async createForm(req, res) {
      sendSuccess(res, await service.createForm(req.auth, req.body), 201);
    },
    async updateForm(req, res) {
      sendSuccess(res, await service.updateForm(req.auth, req.params.formId, req.body));
    },
    async activateForm(req, res) {
      sendSuccess(res, await service.setFormActive(req.auth, req.params.formId, true, req.body));
    },
    async deactivateForm(req, res) {
      sendSuccess(res, await service.setFormActive(req.auth, req.params.formId, false, req.body));
    },
    async deleteForm(req, res) {
      sendSuccess(res, await service.deleteForm(req.auth, req.params.formId));
    },
    async enableRuntime(req, res) {
      sendSuccess(res, await service.setRuntime(req.auth, req.params.formId, true, req.body));
    },
    async disableRuntime(req, res) {
      sendSuccess(res, await service.setRuntime(req.auth, req.params.formId, false, req.body));
    },
    async modules(_req, res) {
      sendSuccess(res, await service.listModules());
    },
    async formCodes(_req, res) {
      sendSuccess(res, await service.listFormCodes());
    },
  };
}
