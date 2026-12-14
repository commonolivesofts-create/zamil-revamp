import { sendPaginated, sendSuccess } from '../../../../shared/responses/apiResponse.js';

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  txt: 'text/plain',
};
const mimeType = (fileName) => {
  const ext = String(fileName).split('.').pop()?.toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
};

/** HTTP adapter for the Personal Requisition Form; rules live in requisition.service.js. */
export function createRequisitionController({ requisitionService }) {
  return {
    async list(req, res) {
      const { page, pageSize, ...filters } = req.query;
      const { total, items } = await requisitionService.list(req.auth, {
        page,
        pageSize,
        ...filters,
      });
      sendPaginated(res, items, { page, limit: pageSize, total });
    },
    async counts(req, res) {
      sendSuccess(res, { counts: await requisitionService.counts(req.auth, req.body) });
    },
    async get(req, res) {
      sendSuccess(res, await requisitionService.get(req.auth, req.params.requisitionId));
    },
    async create(req, res) {
      // multipart: multer.array('files') puts the parsed uploads directly on `req.files`;
      // for JSON requests it is undefined and the insert carries no attachments.
      sendSuccess(res, await requisitionService.create(req.auth, req.body, req.files), 201);
    },
    async changeRecruitmentStatus(req, res) {
      sendSuccess(
        res,
        await requisitionService.changeRecruitmentStatus(
          req.auth,
          req.params.requisitionId,
          req.body,
        ),
      );
    },
    async update(req, res) {
      sendSuccess(
        res,
        await requisitionService.update(req.auth, req.params.requisitionId, req.body, req.files),
      );
    },
    async submit(req, res) {
      sendSuccess(res, await requisitionService.submit(req.auth, req.params.requisitionId));
    },
    async approval(req, res) {
      sendSuccess(res, await requisitionService.approval(req.auth, req.params.requisitionId));
    },
    async remove(req, res) {
      sendSuccess(res, await requisitionService.remove(req.auth, req.params.requisitionId));
    },
    async uploadAttachments(req, res) {
      sendSuccess(
        res,
        await requisitionService.uploadAttachments(req.auth, req.params.requisitionId, req.files),
        201,
      );
    },
    async removeAttachment(req, res) {
      sendSuccess(
        res,
        await requisitionService.removeAttachment(
          req.auth,
          req.params.requisitionId,
          req.params.attachmentId,
        ),
      );
    },
    async downloadAttachment(req, res, next) {
      try {
        const result = await requisitionService.downloadAttachment(
          req.auth,
          req.params.requisitionId,
          req.params.attachmentId,
        );
        res
          .attachment(result.fileName)
          .type(mimeType(result.fileName))
          .set('X-Content-Type-Options', 'nosniff')
          .set('Cache-Control', 'private, no-store')
          .send(result.buffer);
      } catch (error) {
        next(error);
      }
    },

    // --- Lookups (README §8) --------------------------------------------------------------------

    async jobTitles(req, res) {
      sendSuccess(res, await requisitionService.jobTitles(req.query));
    },
    async capabilities(req, res) {
      sendSuccess(res, await requisitionService.capabilities(req.auth));
    },
    async requestor(req, res) {
      sendSuccess(res, await requisitionService.requestor(req.auth));
    },
    async departments(req, res) {
      sendSuccess(res, await requisitionService.departments());
    },
    async sections(req, res) {
      sendSuccess(res, await requisitionService.sections(req.query.departmentId));
    },
    async replacementFor(req, res) {
      sendSuccess(res, await requisitionService.replacementFor(req.auth, req.query.search));
    },
    async budget(req, res) {
      sendSuccess(res, await requisitionService.budget(req.auth, req.query.fullName));
    },
    async filterOptions(req, res) {
      sendSuccess(res, await requisitionService.filterOptions(req.auth));
    },
    async duplicates(req, res) {
      sendSuccess(res, await requisitionService.duplicates(req.auth, req.query));
    },
  };
}
