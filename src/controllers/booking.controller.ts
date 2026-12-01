import { Request, Response, NextFunction } from 'express';
import { bookSeat } from '../services/booking.service';
import { AppError } from '../middlewares/error.middleware';

/**
 * Controller xử lý yêu cầu đặt vé
 * Hỗ trợ cả GET (thử nghiệm nhanh qua URL) và POST (chuẩn REST API)
 */
export const handleBookSeat = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    // Lấy tham số từ Query (GET) hoặc Body (POST)
    const userId = (req.query.userId || req.body?.userId) as string;
    const seatId = (req.query.seatId || req.body?.seatId) as string;

    // Kiểm tra tính hợp lệ của tham số đầu vào (Validation)
    if (!userId || typeof userId !== 'string' || userId.trim() === '') {
      throw new AppError('Lỗi: userId không được để trống!', 400);
    }

    if (!seatId || typeof seatId !== 'string' || seatId.trim() === '') {
      throw new AppError('Lỗi: seatId không được để trống!', 400);
    }

    // Gọi tầng Service xử lý nghiệp vụ khóa phân tán + lưu DB
    const order = await bookSeat(userId.trim(), seatId.trim());

    // Nếu request từ trình duyệt trực tiếp
    if (req.headers.accept?.includes('text/html')) {
      res.status(200).send(`<h1>Thành công!</h1> Đã mua ghế ${seatId}. Mã đơn: ${order.id}`);
      return;
    }

    // Trả về JSON chuẩn REST API
    res.status(200).json({
      success: true,
      message: 'Đặt vé thành công!',
      data: order,
    });
    return;
  } catch (error) {
    // Chuyển toàn bộ lỗi sang Global Error Handler xử lý
    next(error);
  }
};

