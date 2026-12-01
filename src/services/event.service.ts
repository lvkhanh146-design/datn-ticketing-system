import prisma from '../configs/prisma.client';
import redis from '../configs/redis.client';
import { AppError } from '../middlewares/error.middleware';

/**
 * 1. Lấy danh sách sự kiện đang mở bán (PUBLISHED)
 */
export const getPublishedEvents = async () => {
  const events = await prisma.event.findMany({
    where: {
      status: 'PUBLISHED',
    },
    include: {
      zones: {
        select: {
          id: true,
          name: true,
          capacity: true,
          price: true,
        },
      },
    },
    orderBy: {
      createdAt: 'desc',
    },
  });

  return events;
};

/**
 * 2. Lấy danh sách ghế của sự kiện kèm trạng thái tính toán thực tế (Real-time)
 * Kết hợp 2 nguồn dữ liệu:
 * - PostgreSQL: Ghế đã thanh toán/tồn tại trong OrderItem -> SOLD
 * - Redis: Ghế đang được ai đó giữ chỗ tạm thời (lock:seat:{id}) -> HOLDING
 * - Còn lại -> AVAILABLE
 */
export const getEventSeats = async (eventId: string) => {
  // Kiểm tra xem sự kiện có tồn tại không
  const event = await prisma.event.findUnique({
    where: { id: eventId },
  });

  if (!event) {
    throw new AppError('Sự kiện không tồn tại trên hệ thống!', 404);
  }

  // Lấy toàn bộ danh sách ghế thuộc các Zone của sự kiện này
  const seats = await prisma.seat.findMany({
    where: {
      zone: {
        eventId: eventId,
      },
    },
    include: {
      zone: {
        select: {
          name: true,
          price: true,
        },
      },
      orderItems: {
        select: {
          id: true,
        },
      },
    },
    orderBy: [
      { seatRow: 'asc' },
      { seatNumber: 'asc' },
    ],
  });

  if (seats.length === 0) {
    return [];
  }

  // Chuẩn bị danh sách key Redis để kiểm tra trạng thái giữ chỗ
  const lockKeys = seats.map((seat) => `lock:seat:${seat.id}`);

  // Sử dụng lệnh MGET để kiểm tra hàng loạt key trong 1 network round-trip (tối ưu hiệu năng cao)
  const lockValues = await redis.mget(lockKeys);

  // Hợp nhất dữ liệu giữa PostgreSQL và Redis
  const seatsWithRealTimeStatus = seats.map((seat, index) => {
    let currentStatus = 'AVAILABLE';

    if (seat.orderItems.length > 0 || seat.status === 'SOLD') {
      currentStatus = 'SOLD'; // Đã bán cố định trong cơ sở dữ liệu
    } else if (lockValues[index] !== null) {
      currentStatus = 'HOLDING'; // Đang bị giữ tạm trên Redis
    }

    return {
      id: seat.id,
      seatRow: seat.seatRow,
      seatNumber: seat.seatNumber,
      label: `${seat.seatRow}${seat.seatNumber}`,
      zoneName: seat.zone.name,
      price: seat.zone.price,
      status: currentStatus,
      isHoldingBy: lockValues[index] || null, // ID của người đang giữ tạm (nếu có)
    };
  });

  return seatsWithRealTimeStatus;
};

