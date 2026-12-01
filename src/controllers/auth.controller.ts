import { Request, Response, NextFunction } from 'express';
import prisma from '../configs/prisma.client';
import { registerUser, loginUser, getUserProfile } from '../services/auth.service';
import { AuthRequest } from '../middlewares/auth.middleware';
import { AppError } from '../middlewares/error.middleware';

/**
 * Đăng ký tài khoản
 * POST /api/auth/register
 */
export const handleRegister = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { email, password, name } = req.body;

    if (!email || !password || !name) {
      throw new AppError('Vui lòng điền đầy đủ email, password và name!', 400);
    }

    const result = await registerUser(String(email), String(password), String(name));

    res.status(201).json({
      success: true,
      message: 'Đăng ký tài khoản thành công!',
      data: result,
    });
    return;
  } catch (error) {
    next(error);
  }
};

/**
 * Đăng nhập hệ thống
 * POST /api/auth/login
 */
export const handleLogin = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      throw new AppError('Vui lòng cung cấp cả email và mật khẩu!', 400);
    }

    const result = await loginUser(String(email), String(password));

    res.status(200).json({
      success: true,
      message: 'Đăng nhập thành công!',
      data: result,
    });
    return;
  } catch (error) {
    next(error);
  }
};

/**
 * Lấy thông tin tài khoản hiện tại & lịch sử vé đã mua
 * GET /api/auth/profile
 */
export const handleGetProfile = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const userId = req.user?.userId;

    if (!userId) {
      throw new AppError('Không tìm thấy thông tin tài khoản đã xác thực!', 401);
    }

    const profile = await getUserProfile(userId);

    res.status(200).json({
      success: true,
      data: profile,
    });
    return;
  } catch (error) {
    next(error);
  }
};

/**
 * Lấy danh sách một số người dùng mẫu để phục vụ giao diện Demo Web
 * GET /api/auth/demo-users
 */
export const handleGetDemoUsers = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const users = await prisma.user.findMany({
      take: 10,
      select: {
        id: true,
        name: true,
        email: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    res.status(200).json({
      success: true,
      data: users,
    });
    return;
  } catch (error) {
    next(error);
  }
};

