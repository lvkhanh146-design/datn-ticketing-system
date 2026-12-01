import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import redis from '../src/configs/redis.client';

dotenv.config({ path: 'src/.env' });

const prisma = new PrismaClient();

async function generateBulkData() {
  console.log('🚀 Đang khởi tạo dữ liệu mẫu quy mô lớn (Bulk Seeding) cho Load Test...\n');

  // 0. Tự động dọn dẹp các sự kiện Load Test cũ để không bị nhân bản dữ liệu
  console.log('🧹 [0/4] Đang dọn dẹp các sự kiện Load Test cũ & giải phóng khóa Redis...');
  const oldEvents = await prisma.event.findMany({
    where: { name: 'SUPER CONCERT LOAD TEST 2026' },
    select: { id: true },
  });

  if (oldEvents.length > 0) {
    const oldEventIds = oldEvents.map((e) => e.id);
    const oldSeats = await prisma.seat.findMany({
      where: { zone: { eventId: { in: oldEventIds } } },
      select: { id: true },
    });
    const oldSeatIds = oldSeats.map((s) => s.id);

    // Xóa theo thứ tự khóa ngoại
    await prisma.ticket.deleteMany({ where: { seatId: { in: oldSeatIds } } });
    await prisma.orderItem.deleteMany({ where: { seatId: { in: oldSeatIds } } });
    await prisma.seat.deleteMany({ where: { id: { in: oldSeatIds } } });
    await prisma.zone.deleteMany({ where: { eventId: { in: oldEventIds } } });
    await prisma.event.deleteMany({ where: { id: { in: oldEventIds } } });
    console.log(`   - Đã xóa sạch ${oldEvents.length} sự kiện cũ và ${oldSeatIds.length} ghế cũ.`);
  }

  // Xóa các khóa Redis cũ
  try {
    const lockKeys1 = await redis.keys('seat:lock:*');
    const lockKeys2 = await redis.keys('lock:seat:*');
    const allLocks = [...lockKeys1, ...lockKeys2];
    if (allLocks.length > 0) {
      await redis.del(...allLocks);
      console.log(`   - Đã xóa ${allLocks.length} khóa Redis tồn dư.`);
    }
  } catch {}

  console.log('✅ [0/4] Sẵn sàng tạo mới!\n');

  // 1. Tạo 100 người dùng kiểm thử hợp lệ (Load Test Users) để không dính lỗi Foreign Key
  console.log('⏳ [1/4] Đang tạo danh sách 100 người dùng kiểm thử...');
  const testUsersData = [];
  for (let i = 1; i <= 100; i++) {
    testUsersData.push({
      email: `k6-user-${i}@loadtest.com`,
      name: `K6 LoadTest User ${i}`,
    });
  }

  await prisma.user.createMany({
    data: testUsersData,
    skipDuplicates: true,
  });

  const validUsers = await prisma.user.findMany({
    where: {
      email: { startsWith: 'k6-user-' },
    },
    select: { id: true },
  });
  console.log(`✅ [1/4] Đã sẵn sàng ${validUsers.length} tài khoản người dùng hợp lệ!`);

  // 2. Tạo sự kiện dành riêng cho Load Testing
  const event = await prisma.event.create({
    data: {
      name: 'SUPER CONCERT LOAD TEST 2026',
      description: 'Sự kiện quy mô lớn phục vụ đo lường hiệu năng k6',
      startTime: new Date('2026-12-31T20:00:00Z'),
      endTime: new Date('2026-12-31T23:30:00Z'),
      status: 'PUBLISHED',
    },
  });
  console.log(`✅ [2/4] Đã tạo Event: ${event.name} (id: ${event.id})`);

  // 3. Tạo 2 khu vực (VIP & STANDARD)
  const zoneVIP = await prisma.zone.create({
    data: {
      eventId: event.id,
      name: 'ZONE-VIP',
      capacity: 250,
      price: 1000000,
    },
  });

  const zoneSTD = await prisma.zone.create({
    data: {
      eventId: event.id,
      name: 'ZONE-STANDARD',
      capacity: 250,
      price: 500000,
    },
  });
  console.log(`✅ [3/4] Đã tạo 2 Khu vực: ${zoneVIP.name} & ${zoneSTD.name}`);

  // 4. Tạo hàng loạt 500 ghế
  const rowsVIP = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
  const rowsSTD = ['K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'];

  const seatData: Array<{ zoneId: string; seatRow: string; seatNumber: number; status: string }> = [];

  for (const row of rowsVIP) {
    for (let num = 1; num <= 25; num++) {
      seatData.push({ zoneId: zoneVIP.id, seatRow: row, seatNumber: num, status: 'AVAILABLE' });
    }
  }

  for (const row of rowsSTD) {
    for (let num = 1; num <= 25; num++) {
      seatData.push({ zoneId: zoneSTD.id, seatRow: row, seatNumber: num, status: 'AVAILABLE' });
    }
  }

  await prisma.seat.createMany({
    data: seatData,
    skipDuplicates: true,
  });

  const createdSeats = await prisma.seat.findMany({
    where: {
      zone: { eventId: event.id },
    },
    select: {
      id: true,
    },
  });
  console.log(`✅ [4/4] Đã sinh thành công ${createdSeats.length} ghế ngồi trong CSDL!`);

  // Lưu cấu hình ra file JSON để k6 đọc trực tiếp
  const outputFilePath = path.join(__dirname, 'test-seats.json');
  const exportData = {
    eventId: event.id,
    targetSeatId: createdSeats[0]?.id,
    seatIds: createdSeats.map((s) => s.id),
    userIds: validUsers.map((u) => u.id),
  };

  fs.writeFileSync(outputFilePath, JSON.stringify(exportData, null, 2), 'utf-8');
  console.log(`\n💾 Đã cập nhật cấu hình hoàn chỉnh vào: loadtests/test-seats.json`);
  console.log(`🎯 Ghế kiểm thử: ${exportData.targetSeatId}`);
}

generateBulkData()
  .catch((e) => {
    console.error('❌ Lỗi sinh dữ liệu:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    redis.disconnect();
  });
