import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

// Đọc danh sách ghế và user hợp lệ từ file JSON
const testData = JSON.parse(open('./test-seats.json'));
const seatIds = testData.seatIds || [];
const userIds = testData.userIds || [];

// =========================================================================
// CÁC CHỈ SỐ ĐO LƯỜNG TÙY BIẾN
// =========================================================================
const successfulOrders = new Counter('stress_successful_orders');
const conflictRejections = new Counter('stress_conflict_rejections');
const latencyTrend = new Trend('stress_latency_ms');

// =========================================================================
// CẤU HÌNH KỊCH BẢN STRESS TEST (RAMPING VUS)
// =========================================================================
export const options = {
  stages: [
    { duration: '10s', target: 50 },   // Tăng dần từ 0 lên 50 người dùng trong 10s (Warm-up)
    { duration: '30s', target: 150 },  // Duy trì tải nặng 150 người dùng liên tục bắn phá trong 30s
    { duration: '10s', target: 0 },    // Hạ nhiệt dần về 0 (Cool-down)
  ],
  thresholds: {
    // 1. Phản hồi 95% request phải dưới 1500ms ngay cả khi đang tải nặng
    'http_req_duration': ['p(95)<1500'],
  },
};

const API_URL = __ENV.API_URL || 'http://localhost:3000/api/book';

export default function () {
  // Chọn ngẫu nhiên 1 ghế trong danh sách 500 ghế
  const randomSeatIndex = Math.floor(Math.random() * seatIds.length);
  const targetSeatId = seatIds[randomSeatIndex];

  // Lấy một userId hợp lệ ngẫu nhiên
  const randomUserIndex = Math.floor(Math.random() * userIds.length);
  const userId = userIds[randomUserIndex];

  const payload = JSON.stringify({
    userId: userId,
    seatId: targetSeatId,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
    },
    tags: { name: 'StressBooking' },
  };

  const start = Date.now();
  const res = http.post(API_URL, payload, params);
  latencyTrend.add(Date.now() - start);

  // Đánh giá kết quả
  if (res.status === 200) {
    successfulOrders.add(1);
  } else if (res.status === 400) {
    conflictRejections.add(1);
    check(res, {
      'Từ chối hợp lệ khi ghế đã bị chiếm': (r) =>
        r.body.includes('Ghế này đang được người khác giao dịch') ||
        r.body.includes('Ghế này đã có người mua rồi'),
    });
  } else {
    check(res, {
      'Không có lỗi máy chủ 500': (r) => r.status < 500,
    });
  }

  // Nghỉ nhẹ 50ms giữa các lần bấm để mô phỏng hành vi thao tác của người thật
  sleep(0.05);
}
