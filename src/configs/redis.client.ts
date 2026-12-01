import Redis from 'ioredis';
import dotenv from 'dotenv';

// Nạp các biến môi trường từ file .env (nằm trong thư mục src/)
dotenv.config({ path: 'src/.env' });

// Khởi tạo kết nối đến máy chủ Redis Cloud thông qua biến REDIS_URL
const redis = new Redis(process.env.REDIS_URL as string, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

// Lắng nghe sự kiện khi kết nối thành công
redis.on('connect', () => {
  console.log('✅ Đã kết nối thành công tới Redis Cloud (Singapore)!');
});

// Lắng nghe sự kiện nếu có lỗi xảy ra trong quá trình truyền tải
redis.on('error', (err) => {
  console.error('❌ Lỗi kết nối Redis:', err);
});

export default redis;
