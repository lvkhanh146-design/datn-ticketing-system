import prisma from '../configs/prisma.client';
import { acquireLock, releaseLock } from './redisLock.service';
import { sseService } from './sse.service';

export const bookSeat = async (userId: string, seatId: string) => {
  const LOCK_TIME_MS = 600000; // Khóa ghế 10 phút

  // Lớp 1: Redis Distributed Lock — kiểm soát luồng đồng thời
  const isLocked = await acquireLock(seatId, userId, LOCK_TIME_MS);
  if (!isLocked) {
    throw new Error('Ghế này đang được người khác giao dịch. Vui lòng chọn ghế khác!');
  }

  try {
    // 1. Kiểm tra nhanh xem ghế đã có người mua trong CSDL chưa
    const existingItem = await prisma.orderItem.findUnique({
      where: { seatId }
    });

    if (existingItem) {
      throw new Error('Ghế này đã có người mua rồi, vui lòng chọn ghế khác!');
    }

    // 2. Lớp 2: PostgreSQL Transaction — đảm bảo tính ACID khi tạo đơn
    const order = await prisma.$transaction(async (tx) => {
      const newOrder = await tx.order.create({
        data: {
          userId,
          totalAmount: 500000,
          status: 'PENDING',
          expiresAt: new Date(Date.now() + LOCK_TIME_MS),
          items: {
            create: { seatId, price: 500000 }
          }
        },
        include: { items: true }
      });

      // Cập nhật trạng thái ghế sang SOLD
      await tx.seat.update({
        where: { id: seatId },
        data: { status: 'SOLD' }
      });

      return newOrder;
    });

    // Nhả khóa Redis sau khi DB ghi xong
    await releaseLock(seatId, userId);

    // Phát tín hiệu Real-time (SSE) an toàn không đồng bộ
    try {
      sseService.broadcastSeatUpdate(seatId, 'SOLD');
    } catch {}

    return order;

  } catch (error: any) {
    // Luôn nhả khóa Redis khi có lỗi
    await releaseLock(seatId, userId);

    // 1. Bắt lỗi ghế đã có người mua (bắt theo includes để không sợ Prisma bọc thêm chữ)
    if (
      error?.message?.includes('Ghế này đã có người mua rồi') ||
      error?.code === 'P2002' ||
      error?.message?.includes('Unique constraint failed') ||
      error?.message?.includes('P2002')
    ) {
      throw new Error('Ghế này đã có người mua rồi, vui lòng chọn ghế khác!');
    }

    // 2. Lỗi tài khoản
    if (error?.code === 'P2003' || error?.message?.includes('P2003')) {
      throw new Error('Tài khoản không hợp lệ!');
    }

    // 3. Lỗi đang giao dịch
    if (error?.message?.includes('Ghế này đang được người khác giao dịch')) {
      throw error;
    }

    throw new Error('Hệ thống bận, vui lòng thử lại sau.');
  }
};
