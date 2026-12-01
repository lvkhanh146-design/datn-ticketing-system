import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import apiRouter from './routes';
import docsRouter from './routes/docs.routes';
import { errorHandler } from './middlewares/error.middleware';
import { startExpirationWorker } from './services/expiration.service';

// Nạp các biến môi trường
dotenv.config({ path: 'src/.env' });

const app = express();
const PORT = process.env.PORT || 3000;

// Các middleware cơ bản
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Tắt cache cho tất cả response — tránh browser dùng kết quả cũ khi test
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// 1. Phục vụ Giao diện Web Client Frontend từ thư mục public
app.use(express.static(path.join(__dirname, '../public')));

// 2. Tài liệu tương tác API Swagger UI (/api-docs)
app.use('/api-docs', docsRouter);

// 3. Đăng ký toàn bộ các endpoint nghiệp vụ bắt đầu bằng /api
app.use('/api', apiRouter);

// Bắt các route không tồn tại (404)
app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: `Đường dẫn ${req.originalUrl} không tồn tại trên hệ thống!`,
  });
  return;
});

// Global Error Handling Middleware (luôn đặt ở cuối cùng)
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`🚀 Server đang chạy tại: http://localhost:${PORT}`);
  console.log(`📖 Tài liệu Swagger API UI: http://localhost:${PORT}/api-docs`);
  startExpirationWorker();
});

export default app;
