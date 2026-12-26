import { sendSuccess } from '../../../../shared/responses/apiResponse.js';

export function createBirthdayWishesController({ birthdayWishesService }) {
  return {
    sendWish: async (req, res) => {
      const { senderEmployeeNumber, birthdayEmployeeNumber, message } = req.body ?? {};
      const result = await birthdayWishesService.sendWish({
        senderEmployeeNumber,
        birthdayEmployeeNumber,
        message,
      });
      if (!result.success) {
        return res.status(400).json({ success: false, error: result.error });
      }
      return sendSuccess(res, result);
    },
  };
}
