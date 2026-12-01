import { Router } from 'express';
import { handleRegister, handleLogin, handleGetProfile, handleGetDemoUsers } from '../controllers/auth.controller';
import { requireAuth } from '../middlewares/auth.middleware';

const router = Router();

// 1. Đăng ký tài khoản
router.post('/register', handleRegister);

// 2. Đăng nhập hệ thống
router.post('/login', handleLogin);

// 3. Xem hồ sơ & lịch sử đơn hàng (Yêu cầu đăng nhập - JWT Guard)
router.get('/profile', requireAuth as any, handleGetProfile);

// 4. Lấy danh sách demo users cho Giao diện Web
router.get('/demo-users', handleGetDemoUsers);

export default router;

