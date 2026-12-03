import Joi from 'joi';
import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';
import { id, page, pageSize } from '../wf2.validation.js';

const listQuerySchema = Joi.object({
  page,
  pageSize,
  readStatus: Joi.string().valid('ALL', 'UNREAD', 'READ').default('ALL'),
  category: Joi.string().valid('APPROVALS', 'OUTCOMES', 'SYSTEM').optional(),
});
const notificationParams = Joi.object({ notificationId: id.required() });

export function registerNotificationRoutes(router, { signedIn, signedInWrite, service }) {
  router.get('/notifications', ...signedIn({ query: listQuerySchema }), async (req, res) => {
    const { total, items } = await service.list(req.auth.userId, {
      limit: req.query.pageSize,
      offset: (req.query.page - 1) * req.query.pageSize,
      readStatus: req.query.readStatus,
      category: req.query.category,
    });
    sendPaginated(res, items, { page: req.query.page, limit: req.query.pageSize, total });
  });

  router.get('/notifications/unread-count', ...signedIn(), async (req, res) => {
    sendSuccess(res, { unreadCount: await service.unreadCount(req.auth.userId) });
  });

  router.post('/notifications/read-all', ...signedInWrite(), async (req, res) => {
    sendSuccess(res, await service.markAllRead(req.auth.userId));
  });

  router.post(
    '/notifications/:notificationId/read',
    ...signedInWrite({ params: notificationParams }),
    async (req, res) => {
      sendSuccess(res, await service.markRead(req.auth.userId, req.params.notificationId));
    },
  );
}
