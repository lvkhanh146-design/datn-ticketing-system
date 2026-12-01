import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../configs/prisma.client';
import { AppError } from '../middlewares/error.middleware';

const JWT_SECRET = process.env.JWT_SECRET || 'datn_ticketing_super_secret_jwt_key_2026';

/**
 * 1. Đăng ký tài khoản mới (Register)
 */
export const registerUser = async (email: string, password: string, name: string) => {
  // Chuẩn hóa dữ liệu
  const cleanEmail = email.toLowerCase().trim();
  const cleanName = name.trim();

  // Kiểm tra độ dài mật khẩu tối thiểu
  if (password.length < 6) {
    throw new AppError('Mật khẩu phải có độ dài tối thiểu từ 6 ký tự trở lên!', 400);
  }

  // Kiểm tra email đã có người đăng ký chưa
  const existingUser = await prisma.user.findUnique({
    where: { email: cleanEmail },
  });

  if (existingUser) {
    throw new AppError('Email này đã được đăng ký trên hệ thống!', 400);
  }

  // Băm mật khẩu an toàn với độ phức tạp salt = 10
  const hashedPassword = await bcrypt.hash(password, 10);

  // Lưu người dùng mới vào PostgreSQL
  const user = await prisma.user.create({
    data: {
      email: cleanEmail,
      name: cleanName,
      password: hashedPassword,
    },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
    },
  });

  // Tạo mã JSON Web Token (JWT) có hiệu lực 7 ngày
  const token = jwt.sign(
    { userId: user.id, email: user.email },
    JWT_SECRET,
    { expiresIn: '7d' }
  );

  return { user, token };
};

/**
 * 2. Đăng nhập hệ thống (Login)
 */
export const loginUser = async (email: string, password: string) => {
  const cleanEmail = email.toLowerCase().trim();

  // Tìm người dùng theo email
  const user = await prisma.user.findUnique({
    where: { email: cleanEmail },
  });

  // Nếu không thấy hoặc tài khoản chưa có password (tài khoản demo cũ)
  if (!user || !user.password) {
    throw new AppError('Email hoặc mật khẩu không chính xác!', 401);
  }

  // So sánh mật khẩu người dùng nhập với chuỗi băm trong DB
  const isPasswordValid = await bcrypt.compare(password, user.password);

  if (!isPasswordValid) {
    throw new AppError('Email hoặc mật khẩu không chính xác!', 401);
  }

  // Tạo token phiên đăng nhập
  const token = jwt.sign(
    { userId: user.id, email: user.email },
    JWT_SECRET,
    { expiresIn: '7d' }
  );

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
    },
    token,
  };
};

/**
 * 3. Lấy thông tin cá nhân kèm lịch sử mua vé của người dùng hiện tại
 */
export const getUserProfile = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      createdAt: true,
      orders: {
        orderBy: { createdAt: 'desc' },
        include: {
          items: {
            include: {
              seat: {
                select: {
                  seatRow: true,
                  seatNumber: true,
                  zone: { select: { name: true } },
                },
              },
            },
          },
          payment: true,
        },
      },
    },
  });

  if (!user) {
    throw new AppError('Không tìm thấy người dùng!', 404);
  }

  return user;
};

