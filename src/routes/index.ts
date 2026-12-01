import { Router } from 'express';
import bookingRoutes from './booking.routes';
import eventRoutes from './event.routes';
import paymentRoutes from './payment.routes';
import authRoutes from './auth.routes';

const apiRouter = Router();

// 1. Quản lý sự kiện & sơ đồ ghế: /api/events
apiRouter.use('/events', eventRoutes);

// 2. Nghiệp vụ đặt vé: /api/book
apiRouter.use('/', bookingRoutes);

// 3. Webhook thanh toán: /api/payment/webhook
apiRouter.use('/payment', paymentRoutes);

// 4. Xác thực & Tài khoản: /api/auth
apiRouter.use('/auth', authRoutes);

export default apiRouter;
