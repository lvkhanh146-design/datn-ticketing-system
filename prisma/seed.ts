import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';

dotenv.config({ path: 'src/.env' });

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Đang tạo dữ liệu mẫu...\n');

  // 1. Tạo 2 User mẫu (upsert: tạo mới nếu chưa có, lấy lại nếu đã có)
  const user1 = await prisma.user.upsert({
    where: { email: 'user1@demo.com' },
    update: {},
    create: { email: 'user1@demo.com', name: 'Nguyễn Văn A' },
  });
  console.log(`✅ User 1: ${user1.name} (id: ${user1.id})`);

  const user2 = await prisma.user.upsert({
    where: { email: 'user2@demo.com' },
    update: {},
    create: { email: 'user2@demo.com', name: 'Trần Thị B' },
  });
  console.log(`✅ User 2: ${user2.name} (id: ${user2.id})`);

  // 2. Tạo Event mẫu
  const event = await prisma.event.create({
    data: {
      name: 'Concert Demo ĐATN 2026',
      description: 'Sự kiện demo cho buổi báo cáo',
      startTime: new Date('2026-12-01T19:00:00Z'),
      endTime: new Date('2026-12-01T22:00:00Z'),
      status: 'PUBLISHED',
    },
  });
  console.log(`✅ Event: ${event.name}`);

  // 3. Tạo Zone VIP
  const zone = await prisma.zone.create({
    data: {
      eventId: event.id,
      name: 'VIP',
      capacity: 5,
      price: 500000,
    },
  });
  console.log(`✅ Zone: ${zone.name}`);

  // 4. Tạo 3 ghế mẫu
  const seats = await Promise.all(
    [
      { seatRow: 'A', seatNumber: 1 },
      { seatRow: 'A', seatNumber: 2 },
      { seatRow: 'A', seatNumber: 3 },
    ].map((s) =>
      prisma.seat.create({
        data: { zoneId: zone.id, ...s, status: 'AVAILABLE' },
      })
    )
  );

  console.log('\n🪑 Ghế đã tạo:');
  seats.forEach((s) => console.log(`   Ghế ${s.seatRow}${s.seatNumber} → id: ${s.id}`));

  console.log('\n=====================================================');
  console.log('📋 THÔNG TIN ĐỂ DEMO — COPY VÀ GIỮ LẠI');
  console.log('=====================================================');
  console.log(`\n👤 User 1 (Nguyễn Văn A):`);
  console.log(`   userId  = ${user1.id}`);
  console.log(`\n👤 User 2 (Trần Thị B):`);
  console.log(`   userId  = ${user2.id}`);
  console.log(`\n🪑 Ghế:`);
  console.log(`   seatId A1 = ${seats[0].id}`);
  console.log(`   seatId A2 = ${seats[1].id}`);
  console.log(`   seatId A3 = ${seats[2].id}`);
  console.log('\n=====================================================');
  console.log('🎬 KỊCH BẢN DEMO:');
  console.log('-----------------------------------------------------');
  console.log('Tab 1 (User1 đặt A1):');
  console.log(`http://localhost:3000/api/book?userId=${user1.id}&seatId=${seats[0].id}`);
  console.log('\nTab 2 (User2 cũng đặt A1 — cùng lúc):');
  console.log(`http://localhost:3000/api/book?userId=${user2.id}&seatId=${seats[0].id}`);
  console.log('\nTab 3 (User2 đặt A2 — ghế khác):');
  console.log(`http://localhost:3000/api/book?userId=${user2.id}&seatId=${seats[1].id}`);
  console.log('=====================================================\n');
}

main()
  .catch((e) => {
    console.error('❌ Lỗi seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
