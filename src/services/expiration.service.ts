import prisma from '../configs/prisma.client';
import redis from '../configs/redis.client';
import { sseService } from './sse.service';

/**
 * Quét và tự động hủy các đơn hàng giữ chỗ quá hạn thanh toán (PENDING & expiresAt < hiện tại).
 * Giải phóng ghế về trạng thái AVAILABLE và bắn tín hiệu SSE để Web tự đổi lại màu xanh.
 */
export const releaseExpiredOrders = async () => {
  try {
    const now = new Date();

    // 1. Tìm tất cả đơn hàng PENDING đã quá hạn giữ chỗ
    const expiredOrders = await prisma.order.findMany({
      where: {
        status: 'PENDING',
        expiresAt: {
          lt: now,
        },
      },
      include: {
        items: {
          select: {
            seatId: true,
          },
        },
      },
      take: 50, // Xử lý theo lô để tránh quá tải DB nếu có nhiều đơn hết hạn cùng lúc
    });

    if (expiredOrders.length === 0) {
      return;
    }

    const orderIds = expiredOrders.map((o) => o.id);
    const seatIds = expiredOrders.flatMap((o) => o.items.map((item) => item.seatId));

    // 2. Thực thi Transaction thu hồi ghế và hủy đơn
    await prisma.$transaction(async (tx) => {
      // Đổi trạng thái các đơn hết hạn sang CANCELLED
      await tx.order.updateMany({
        where: {
          id: { in: orderIds },
          status: 'PENDING', // Chốt chặn an toàn tránh đụng độ nếu khách vừa kịp thanh toán
        },
        data: {
          status: 'CANCELLED',
        },
      });

      // Xóa OrderItem để giải phóng ràng buộc @@unique([seatId])
      await tx.orderItem.deleteMany({
        where: {
          orderId: { in: orderIds },
        },
      });

      // Trả lại trạng thái ghế sang AVAILABLE
      if (seatIds.length > 0) {
        await tx.seat.updateMany({
          where: {
            id: { in: seatIds },
          },
          data: {
            status: 'AVAILABLE',
          },
        });
      }
    });

    // 3. Xóa khóa Redis (nếu còn sót) và phát tín hiệu Real-time cho Web
    if (seatIds.length > 0) {
      const lockKeys = seatIds.map((id) => `lock:seat:${id}`);
      await redis.del(...lockKeys).catch(() => {});

      for (const seatId of seatIds) {
        try {
          sseService.broadcastSeatUpdate(seatId, 'AVAILABLE');
        } catch {
          // Bỏ qua lỗi SSE để không ảnh hưởng worker
        }
      }
    }

    console.log(
      `⏱️ [Expiration Worker] Đã tự động hủy ${orderIds.length} đơn quá hạn và giải phóng ${seatIds.length} ghế về AVAILABLE.`
    );
  } catch (error) {
    console.error('❌ [Expiration Worker] Lỗi khi quét đơn quá hạn:', error);
  }
};

/**
 * Khởi chạy tiến trình quét đơn quá hạn định kỳ mỗi 30 giây
 */
export const startExpirationWorker = () => {
  const INTERVAL_MS = 30000; // 30 giây quét 1 lần

  // Chạy kiểm tra lần đầu sau khi server khởi động 5 giây
  setTimeout(() => {
    releaseExpiredOrders();
  }, 5000);

  setInterval(() => {
    releaseExpiredOrders();
  }, INTERVAL_MS);

  console.log('⏱️ [Expiration Worker] Đã kích hoạt chế độ tự động thu hồi vé quá hạn (chu kỳ 30s).');
};
