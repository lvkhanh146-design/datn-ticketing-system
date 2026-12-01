// 1. Nhập kết nối Redis từ thư mục configs mà chúng ta đã làm ở Bước 2
import redis from '../configs/redis.client';

/**
 * Hàm giữ chỗ (Khóa) một chiếc ghế
 * @param seatId ID của chiếc ghế cần mua
 * @param userId ID của người dùng đang muốn mua
 * @param ttlMilliseconds Thời gian giữ chỗ tối đa (mili-giây), ví dụ: 600000 (10 phút)
 * @returns true nếu khóa thành công, false nếu ghế đã bị người khác giữ
 */
export const acquireLock = async (seatId: string, userId: string, ttlMilliseconds: number): Promise<boolean> => {
  const lockKey = `lock:seat:${seatId}`;
  
  const result = await redis.set(
    lockKey, 
    userId, 
    'PX',   
    ttlMilliseconds, 
    'NX'    
  );
  
  return result === 'OK';
};

/**
 * Hàm mở khóa giải phóng ghế (Sử dụng Lua Script để đảm bảo tính nguyên tử)
 * @param seatId ID của chiếc ghế cần giải phóng
 * @param userId ID của người dùng đang giữ khóa (để đảm bảo không xóa nhầm khóa của người khác)
 * @returns true nếu giải phóng thành công, false nếu khóa không tồn tại hoặc không thuộc về user này
 */
export const releaseLock = async (seatId: string, userId: string): Promise<boolean> => {
  const lockKey = `lock:seat:${seatId}`;

  const luaScript = `
    if redis.call("get", KEYS[1]) == ARGV[1] then
      return redis.call("del", KEYS[1])
    else
      return 0
    end
  `;

  const result = await redis.eval(luaScript, 1, lockKey, userId);

  return result === 1;
};