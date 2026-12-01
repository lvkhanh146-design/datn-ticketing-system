import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { AppError } from './error.middleware';

// Mở rộng interface Request của Express để chứa thông tin user sau khi giải mã JWT
export interface AuthRequest extends Request {
  user?: {
    userId: string;
    email: string;
  };
}

/**
 * Middleware xác thực người dùng (Auth Guard)
 * Yêu cầu request phải có header: Authorization: Bearer <token>
 */
export const requireAuth = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError('Bạn chưa đăng nhập! Vui lòng cung cấp mã truy cập (Token).', 401);
  }

  // Tách lấy token thực tế đằng sau từ khóa "Bearer "
  const token = authHeader.split(' ')[1];
  const jwtSecret = process.env.JWT_SECRET || 'datn_ticketing_super_secret_jwt_key_2026';

  try {
    const decoded = jwt.verify(token, jwtSecret) as {
      userId: string;
      email: string;
    };

    // Đính kèm thông tin user đã xác thực vào request để các controller phía sau sử dụng
    req.user = decoded;
    next();
  } catch (error: any) {
    if (error.name === 'TokenExpiredError') {
      throw new AppError('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại!', 401);
    }
    throw new AppError('Mã truy cập không hợp lệ!', 401);
  }
};

