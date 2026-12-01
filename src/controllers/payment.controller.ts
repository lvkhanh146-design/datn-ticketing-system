import { Request, Response, NextFunction } from 'express';
import { processPaymentWebhook } from '../services/payment.service';
import { AppError } from '../middlewares/error.middleware';

/**
 * Controller: Tiếp nhận Webhook thông báo kết quả thanh toán từ Cổng thanh toán
 * POST /api/payment/webhook
 */
export const handlePaymentWebhook = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { orderId, status, method } = req.body;

    if (!orderId || !status) {
      throw new AppError('Thiếu thông tin orderId hoặc status trong request body!', 400);
    }

    const result = await processPaymentWebhook({
      orderId: String(orderId).trim(),
      status: status,
      method: method ? String(method).trim() : undefined,
    });

    res.status(200).json({
      success: true,
      ...result,
    });
    return;
  } catch (error) {
    next(error);
  }
};

