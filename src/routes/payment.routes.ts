import { Router } from 'express';
import { handlePaymentWebhook } from '../controllers/payment.controller';

const router = Router();

// Endpoint tiếp nhận webhook từ cổng thanh toán
router.post('/webhook', handlePaymentWebhook);

export default router;

