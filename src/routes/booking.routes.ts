import { Router } from 'express';
import { handleBookSeat } from '../controllers/booking.controller';

const router = Router();

// Hỗ trợ GET để tiện test trực tiếp trên trình duyệt
router.get('/book', handleBookSeat);

// Hỗ trợ POST cho kịch bản Load test (k6) và Frontend sau này
router.post('/book', handleBookSeat);

export default router;

