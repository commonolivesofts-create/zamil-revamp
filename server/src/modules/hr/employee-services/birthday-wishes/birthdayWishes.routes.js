import { Router } from 'express';

export function createBirthdayWishesRouter({ birthdayWishesService, authenticate }) {
  const router = Router();
  router.get('/today', authenticate, async (req, res) => {
    const exclude = req.query.exclude;
    const employees = await birthdayWishesService.getTodayBirthdays(exclude);
    res.json({ employees });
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
    return res.json({ success: true, emailSent: result.emailSent });
  });
  return router;
}
