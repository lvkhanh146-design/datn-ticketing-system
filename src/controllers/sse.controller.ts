import { Request, Response } from 'express';
import { sseService } from '../services/sse.service';

/**
 * Controller thiết lập luồng Server-Sent Events (SSE) cho sơ đồ ghế của sự kiện
 * GET /api/events/:id/seats/stream
 */
export const handleSeatsStream = (req: Request, res: Response) => {
  const { id } = req.params;

  if (!id || typeof id !== 'string') {
    res.status(400).json({ success: false, message: 'Thiếu ID sự kiện!' });
    return;
  }

  // Cấu hình Header chuẩn bắt buộc cho Server-Sent Events
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no', // Ngăn proxy / nginx đệm gói tin
  });

  // Đăng ký client vào dịch vụ SSE
  sseService.addClient(id.trim(), res);
};
