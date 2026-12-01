import { Router } from 'express';
import { handleGetEvents, handleGetEventSeats } from '../controllers/event.controller';
import { handleSeatsStream } from '../controllers/sse.controller';

const router = Router();

// Lấy danh sách sự kiện mở bán
router.get('/', handleGetEvents);

// Lấy sơ đồ ghế và trạng thái ban đầu của một sự kiện
router.get('/:id/seats', handleGetEventSeats);

// Luồng Server-Sent Events (SSE) cập nhật trạng thái đổi màu ghế thời gian thực
router.get('/:id/seats/stream', handleSeatsStream);

export default router;

