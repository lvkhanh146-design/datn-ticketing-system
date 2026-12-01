import { Request, Response, NextFunction } from 'express';

export class AppError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

/**
 * Middleware bắt lỗi toàn cục (Global Error Handling Middleware)
 * Express 5 tự động chuyển các lỗi Promise rejected / throw trong async handler vào đây.
 */
export const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const statusCode = err.statusCode || 400;
  const message = err.message || 'Đã có lỗi xảy ra trên hệ thống!';

  // Chỉ in log khi là lỗi hệ thống nghiêm trọng (>= 500), tránh nghẽn I/O khi bắn hàng vạn request
  if (statusCode >= 500) {
    console.error(`❌ [Error ${statusCode}] ${req.method} ${req.url}:`, message);
  }

  // Nếu request đến từ trình duyệt xem trực tiếp (Accept: text/html)
  if (req.headers.accept?.includes('text/html')) {
    res.status(statusCode).send(`<h1>Thất bại!</h1> ${message}`);
    return;
  }

  // Mặc định trả về định dạng JSON chuẩn cho API / Postman / Load test
  res.status(statusCode).json({
    success: false,
    message,
    statusCode,
  });
  return;
};

