import prisma from '../configs/prisma.client';
import redis from '../configs/redis.client';
import { AppError } from '../middlewares/error.middleware';
import { sseService } from './sse.service';

interface PaymentWebhookPayload {
  orderId: string;
  status: 'SUCCESS' | 'FAILED';
  method?: string;
}

/**
 * Xử lý webhook từ cổng thanh toán (VNPAY, MoMo, Ngân hàng)
 */
export const processPaymentWebhook = async (payload: PaymentWebhookPayload) => {
  const { orderId, status, method = 'VNPAY' } = payload;

  if (!orderId) {
    throw new AppError('Thiếu orderId trong payload thanh toán!', 400);
  }

  // 1. Kiểm tra đơn hàng có tồn tại không
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: true,
    },
  });

  if (!order) {
    throw new AppError(`Không tìm thấy đơn hàng với mã: ${orderId}`, 404);
  }

  // Idempotency: Nếu đơn hàng đã xử lý xong trước đó, trả về luôn để tránh cộng tiền/tạo vé 2 lần
  if (order.status === 'PAID') {
    return {
      message: 'Đơn hàng này đã được thanh toán và kích hoạt vé từ trước!',
      orderId: order.id,
      status: 'PAID',
    };
  }

  // 2. KỊCH BẢN A: THANH TOÁN THÀNH CÔNG (SUCCESS)
  if (status === 'SUCCESS') {
    const updatedOrder = await prisma.$transaction(async (tx) => {
      // a. Đổi trạng thái đơn hàng sang PAID
      const paidOrder = await tx.order.update({
        where: { id: orderId },
        data: { status: 'PAID' },
      });

      // b. Tạo bản ghi thanh toán (Payment)
      await tx.payment.create({
        data: {
          orderId: order.id,
          amount: order.totalAmount,
          method: method,
          status: 'COMPLETED',
        },
      });

      // c. Tự động xuất vé điện tử (Ticket) kèm mã QR cho từng ghế trong đơn
      for (const item of order.items) {
        await tx.ticket.upsert({
          where: { seatId: item.seatId },
          update: {},
          create: {
            seatId: item.seatId,
            qrCode: `TICKET-${order.id.slice(0, 8)}-${item.seatId.slice(0, 8)}`,
            status: 'ACTIVE',
          },
        });

        // Đảm bảo ghế chuyển trạng thái vĩnh viễn sang SOLD
        await tx.seat.update({
          where: { id: item.seatId },
          data: { status: 'SOLD' },
        });
      }

      return paidOrder;
    });

    // Giải phóng triệt để khóa tạm thời trên Redis (vì vé đã sang trạng thái cố định ở DB)
    const redisKeys = order.items.map((item) => `lock:seat:${item.seatId}`);
    if (redisKeys.length > 0) {
      await redis.del(...redisKeys);
    }

    return {
      message: 'Xác nhận thanh toán thành công và đã xuất vé điện tử!',
      orderId: updatedOrder.id,
      status: 'PAID',
    };
  }

  // 3. KỊCH BẢN B: THANH TOÁN THẤT BẠI HOẶC KHÁCH HỦY (FAILED)
  if (status === 'FAILED') {
    await prisma.$transaction(async (tx) => {
      // a. Cập nhật đơn hàng thành CANCELLED
      await tx.order.update({
        where: { id: orderId },
        data: { status: 'CANCELLED' },
      });

      // b. Xóa các bản ghi OrderItem để trả lại tính duy nhất @@unique([seatId])
      await tx.orderItem.deleteMany({
        where: { orderId: orderId },
      });

      // c. Trả lại trạng thái ghế sang AVAILABLE để người khác có thể mua ngay
      for (const item of order.items) {
        await tx.seat.update({
          where: { id: item.seatId },
          data: { status: 'AVAILABLE' },
        });
        try {
          sseService.broadcastSeatUpdate(item.seatId, 'AVAILABLE');
        } catch {}
      }
    });

    // Giải phóng ngay lập tức khóa giữ chỗ Redis để người khác mua được ngay
    const redisKeys = order.items.map((item) => `lock:seat:${item.seatId}`);
    if (redisKeys.length > 0) {
      await redis.del(...redisKeys);
    }

    return {
      message: 'Đơn hàng đã được hủy, ghế đã được giải phóng về trạng thái trống!',
      orderId: order.id,
      status: 'CANCELLED',
    };
  }

  throw new AppError('Trạng thái thanh toán không hợp lệ (chỉ chấp nhận SUCCESS hoặc FAILED)!', 400);
};

