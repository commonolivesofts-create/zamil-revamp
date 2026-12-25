import { Router } from 'express';
import { sendSuccess } from '../../../../shared/responses/apiResponse.js';

const ALLOWED_TYPES = new Set(['BIRTHDAY', 'WORK_ANNIVERSARY']);

export function createBirthdayWishesRouter({ birthdayWishesService, authenticate }) {
  const router = Router();
  router.get('/today', authenticate, async (req, res) => {
    const exclude = req.query.exclude;
    const employees = await birthdayWishesService.getTodayBirthdays(exclude);
    sendSuccess(res, { employees });
  });

  router.get('/today-anniversaries', authenticate, async (req, res) => {
    const exclude = req.query.exclude;
    const employees = await birthdayWishesService.getTodayAnniversaries(exclude);
    sendSuccess(res, { employees });
  });

  router.get('/today-celebrations', authenticate, async (req, res) => {
    const exclude = req.query.exclude;
    const employees = await birthdayWishesService.getTodayCelebrations(exclude);
    sendSuccess(res, { employees });
  });

  router.post('/send', authenticate, async (req, res) => {
    const {
      senderEmployeeNumber,
      birthdayEmployeeNumber,
      recipientEmployeeNumber,
      celebrationType,
      message,
    } = req.body ?? {};
    const result = await birthdayWishesService.sendWish({
      senderEmployeeNumber,
      birthdayEmployeeNumber,
      recipientEmployeeNumber,
      celebrationType,
      message,
    });
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return sendSuccess(res, { emailSent: result.emailSent });
  });

  router.get('/received-wishes', authenticate, async (req, res) => {
    const empNo = req.query.empNo || '';
    const type = req.query.type;
    if (type !== undefined && String(type).trim() !== '') {
      const normalized = String(type).trim().toUpperCase();
      if (!ALLOWED_TYPES.has(normalized)) {
        return res.status(400).json({ success: false, error: 'Unsupported celebration type' });
      }
      const result = await birthdayWishesService.getReceivedWishes(empNo, normalized);
      if (result && result.success === false) {
        return res.status(400).json({ success: false, error: result.error });
      }
      return sendSuccess(res, { wishes: result.wishes ?? [] });
    }
    const result = await birthdayWishesService.getReceivedWishes(empNo);
    return sendSuccess(res, { wishes: result?.wishes ?? [] });
  });

  router.post('/received-wishes/mark-read', authenticate, async (req, res) => {
    const recipientEmpNo = req.auth?.employeeNumber;
    if (!recipientEmpNo) {
      return res.status(400).json({ success: false, error: 'Recipient is required' });
    }
    const type = req.body?.type;
    let normalized;
    if (type !== undefined && type !== null && String(type).trim() !== '') {
      normalized = String(type).trim().toUpperCase();
      if (!ALLOWED_TYPES.has(normalized)) {
        return res.status(400).json({ success: false, error: 'Unsupported celebration type' });
      }
    }
    try {
      const result = await birthdayWishesService.markReceivedWishesRead(
        recipientEmpNo,
        normalized,
      );
      if (result && result.success === false) {
        return res.status(400).json({ success: false, error: result.error });
      }
      return sendSuccess(res, { updatedCount: result?.updatedCount ?? 0 });
    } catch {
      return res.status(500).json({ success: false, error: 'Failed to mark wishes as read' });
    }
  });

  router.get('/avatar/:employeeNumber', authenticate, async (req, res) => {
    const image = await birthdayWishesService.getEmployeeAvatar(req.params.employeeNumber);
    if (!image || !image.data?.length) {
      return res.set('Cache-Control', 'private, no-store').status(404).end();
    }
    return res
      .set('Cache-Control', 'private, no-cache, must-revalidate')
      .set('X-Content-Type-Options', 'nosniff')
      .type(image.mimeType)
      .end(image.data);
  });

  return router;
}
