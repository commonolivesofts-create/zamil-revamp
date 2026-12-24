import { Router } from 'express';
import { sendSuccess } from '../../../../shared/responses/apiResponse.js';

export function createBirthdayWishesRouter({ birthdayWishesService, authenticate }) {
  const router = Router();
  router.get('/today', authenticate, async (req, res) => {
    const exclude = req.query.exclude;
    const employees = await birthdayWishesService.getTodayBirthdays(exclude);
    sendSuccess(res, { employees });
  });

  router.post('/send', authenticate, async (req, res) => {
    const { senderEmployeeNumber, birthdayEmployeeNumber, message } = req.body ?? {};
    const result = await birthdayWishesService.sendWish({
      senderEmployeeNumber,
      birthdayEmployeeNumber,
      message,
    });
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }
    return sendSuccess(res, { emailSent: result.emailSent });
  });

  router.get('/received-wishes', authenticate, async (req, res) => {
    const empNo = req.query.empNo || '';
    const wishes = await birthdayWishesService.getReceivedWishes(empNo);
    sendSuccess(res, { wishes });
  });
  return router;
}
