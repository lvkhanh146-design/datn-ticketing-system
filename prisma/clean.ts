import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import redis from '../src/configs/redis.client';

dotenv.config({ path: 'src/.env' });

const prisma = new PrismaClient();

/**
 * Script dọn dẹp toàn bộ dữ liệu đơn hàng, vé, ghế và sự kiện
 * Đưa cơ sở dữ liệu và Redis về trạng thái sạch ban đầu để chuẩn bị test mới
 */
async function cleanDatabase() {
  console.log('🧹 Bắt đầu dọn dẹp toàn bộ dữ liệu (Reset Database & Redis)...\n');

  try {
    // 1. Xóa vé điện tử và thanh toán
    console.log('⏳ [1/5] Đang xóa Tickets & Payments...');
    const delTickets = await prisma.ticket.deleteMany({});
    const delPayments = await prisma.payment.deleteMany({});
    console.log(`   - Đã xóa ${delTickets.count} vé và ${delPayments.count} giao dịch thanh toán.`);

    // 2. Xóa chi tiết đơn hàng và đơn hàng
    console.log('⏳ [2/5] Đang xóa OrderItems & Orders...');
    const delItems = await prisma.orderItem.deleteMany({});
    const delOrders = await prisma.order.deleteMany({});
    console.log(`   - Đã xóa ${delItems.count} chi tiết ghế và ${delOrders.count} đơn hàng.`);

    // 3. Xóa toàn bộ ghế và khu vực
    console.log('⏳ [3/5] Đang xóa Seats & Zones...');
    const delSeats = await prisma.seat.deleteMany({});
    const delZones = await prisma.zone.deleteMany({});
    console.log(`   - Đã xóa ${delSeats.count} ghế ngồi và ${delZones.count} khu vực.`);

    // 4. Xóa toàn bộ sự kiện
    console.log('⏳ [4/5] Đang xóa Events...');
    const delEvents = await prisma.event.deleteMany({});
    console.log(`   - Đã xóa ${delEvents.count} sự kiện.`);

    // 5. Xóa sạch các khóa phân tán trong Redis
    console.log('⏳ [5/5] Đang giải phóng toàn bộ khóa Redis...');
    const lockKeys1 = await redis.keys('seat:lock:*');
    const lockKeys2 = await redis.keys('lock:seat:*');
    const allLockKeys = [...lockKeys1, ...lockKeys2];

    if (allLockKeys.length > 0) {
      await redis.del(...allLockKeys);
      console.log(`   - Đã xóa ${allLockKeys.length} khóa Redis.`);
    } else {
      console.log('   - Không có khóa Redis nào bị treo.');
    }

    console.log('\n✨ DỌN DẸP THÀNH CÔNG! Cơ sở dữ liệu và Redis đã sạch 100%.');
    console.log('👉 Bây giờ bạn có thể chạy:');
    console.log('   - "npm run seed:bulk" để tạo concert 500 ghế mới tinh');
    console.log('   - Hoặc "npm run seed" để tạo concert demo 3 ghế');

  } catch (err) {
    console.error('❌ Lỗi khi dọn dẹp dữ liệu:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    redis.disconnect();
  }
}

cleanDatabase();
