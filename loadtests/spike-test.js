import http from 'k6/http';
import { check } from 'k6';
import { Counter, Trend } from 'k6/metrics';

// =========================================================================
// ĐỌC THÔNG TIN DỮ LIỆU TỪ TEST-SEATS.JSON
// =========================================================================
const testData = JSON.parse(open('./test-seats.json'));
const TARGET_SEAT_ID = __ENV.TARGET_SEAT_ID || testData.targetSeatId;
const VALID_USER_IDS = testData.userIds || [];

// =========================================================================
// CÁC CHỈ SỐ ĐO LƯỜNG TÙY BIẾN (CUSTOM METRICS)
// =========================================================================
const successfulBookings = new Counter('successful_bookings'); // Đếm số vé bán thành công
const rejectedBookings = new Counter('rejected_bookings');     // Đếm số request bị chặn (đúng kỳ vọng)
const doubleBookingDetected = new Counter('double_booking_detected'); // Phát hiện trùng vé (LỖI NẾU > 0)
const bookingDuration = new Trend('booking_duration_ms');      // Thời gian xử lý từng request (ms)

// =========================================================================
// CẤU HÌNH KỊCH BẢN KIỂM THỬ (TEST SCENARIO CONFIG)
// =========================================================================
export const options = {
  scenarios: {
    // Kịch bản Spike: Mô phỏng 100 người dùng ảo đồng thời 
    // cùng bấm nút mua ĐÚNG 1 CHIẾC GHẾ trong cùng 1 khoảnh khắc.
    seat_rush: {
      executor: 'shared-iterations',
      vus: 100,             // 100 người dùng ảo (Virtual Users) gửi đồng thời
      iterations: 500,      // Tổng cộng 500 lượt request tranh chấp
      maxDuration: '30s',    // Giới hạn thời gian tối đa
    },
  },
  thresholds: {
    // TIÊU CHUẨN NGHIÊM NGẶT ĐẢM BẢO CHẤT LƯỢNG ĐỒ ÁN:
    // 1. Chỉ duy nhất ĐÚNG 1 request được phép thành công
    'successful_bookings': ['count==1'],
    
    // 2. Tuyệt đối KHÔNG ĐƯỢC có tình trạng bán trùng vé (Double-booking = 0)
    'double_booking_detected': ['count==0'],
    
    // 3. 95% số request phải được phản hồi trong vòng dưới 1000ms
    'http_req_duration': ['p(95)<1000'],
  },
};

const API_URL = __ENV.API_URL || 'http://localhost:3000/api/book';

export default function () {
  // Lấy một userId hợp lệ từ danh sách test users đã sinh
  const userIndex = (__VU - 1) % VALID_USER_IDS.length;
  const userId = VALID_USER_IDS[userIndex];

  const payload = JSON.stringify({
    userId: userId,
    seatId: TARGET_SEAT_ID,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
    },
    tags: { name: 'BookSeatRush' },
  };

  const startTime = Date.now();
  const res = http.post(API_URL, payload, params);
  bookingDuration.add(Date.now() - startTime);

  // Phân tích kết quả HTTP trả về
  if (res.status === 200) {
    successfulBookings.add(1);
    console.log(`🏆 [VU ${__VU}] THẮNG KHÓA VÀ MUA THÀNH CÔNG VÉ!`);
  } else if (res.status === 400) {
    rejectedBookings.add(1);
    
    check(res, {
      'Bị từ chối hợp lệ (Ghế đang giữ hoặc đã bán)': (r) =>
        r.body.includes('Ghế này đang được người khác giao dịch') ||
        r.body.includes('Ghế này đã có người mua rồi'),
    });
  } else {
    console.error(`⚠️ [VU ${__VU}] Lỗi không mong muốn: ${res.status} - ${res.body}`);
  }
}
