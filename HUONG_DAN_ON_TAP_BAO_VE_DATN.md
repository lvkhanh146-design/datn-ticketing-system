# 🎓 HƯỚNG DẪN ÔN TẬP BẢO VỆ ĐATN: TOÀN BỘ KIẾN TRÚC & CODE DỰ ÁN BÁN VÉ CONCERT
> **Mục đích tài liệu:** Tài liệu này được thiết kế theo dạng hỏi - đáp, giải thích cặn kẽ từng dòng code và nguyên lý hoạt động từ A-Z để bạn nạp vào AI (Gemini/ChatGPT) hoặc dùng tự ôn tập, hiểu sâu bản chất dự án nhằm tự tin trả lời bất kỳ câu hỏi phản biện nào của Hội đồng chấm tốt nghiệp.

---

## 📌 PHẦN 1: BÀI TOÁN & Ý TƯỞNG CỐT LÕI (NÓI GÌ KHI THẦY CÔ HỎI?)

### 1. Bài toán thực tế là gì?
Khi mở bán vé concert các ca sĩ nổi tiếng (Taylor Swift, BlackPink, Anh Trai Say Hi...):
- Hàng chục ngàn người cùng bấm nút **"Mua ghế A1"** trong cùng một giây.
- **Vấn đề Race Condition (Tranh chấp tài nguyên đồng thời):** Nếu 2 request cùng kiểm tra thấy ghế A1 còn trống và cùng ghi vào database, 2 người sẽ mua chung 1 vé $\rightarrow$ **Double-booking (Bán trùng vé)**.
- **Vấn đề quá tải Database:** Nếu 10.000 người cùng lúc gửi query xuống Database quan hệ (PostgreSQL), hệ thống sẽ bị nghẽn kết nối (Connection Pool Exhausted), treo hoặc sập server.

### 2. Giải pháp cốt lõi của đề tài là gì?
Hệ thống sử dụng **Kiến trúc Bảo vệ 2 Lớp (Two-Layer Defense)**:
- **Lớp 1 (Người gác cổng - Redis Distributed Lock):** Chặn đứng 9.999 request ngay tại bộ nhớ RAM siêu tốc của Redis. Chỉ cho **đúng 1 request thắng** đi tiếp vào trong.
- **Lớp 2 (Sổ cái lưu trữ - PostgreSQL ACID Transaction):** Bọc trong một Transaction và bảo vệ bằng ràng buộc duy nhất `@@unique([seatId])` trên bảng `OrderItem`. Nếu có bất kỳ sự cố nào lọt qua Lớp 1, Database sẽ tự động Rollback, đảm bảo tính đúng đắn về mặt toán học.

---

## 📌 PHẦN 2: BẢN ĐỒ CẤU TRÚC CODE (TỪNG FILE LÀM NHIỆM VỤ GÌ?)

Dự án được viết theo chuẩn **MVC Phân tầng (Layered Architecture)** để code sạch, dễ mở rộng:

```text
datn-ticketing-system/
│
├── prisma/
│   ├── schema.prisma              <-- Thiết kế 8 bảng Database
│   └── seed.ts                    <-- Script sinh dữ liệu mẫu để demo
│
├── src/
│   ├── configs/                   <-- Khởi tạo kết nối dịch vụ ngoài
│   │   ├── prisma.client.ts       <-- Kết nối Neon PostgreSQL (Singleton)
│   │   └── redis.client.ts        <-- Kết nối Redis Cloud (ioredis)
│   │
│   ├── middlewares/               <-- Các bộ lọc trung gian
│   │   ├── auth.middleware.ts     <-- Kiểm tra JWT Token khi đăng nhập
│   │   └── error.middleware.ts    <-- Bộ bắt lỗi toàn cục tập trung
│   │
│   ├── services/                  <-- [TRÁI TIM] Toàn bộ logic nghiệp vụ
│   │   ├── redisLock.service.ts   <-- Thuật toán Khóa phân tán Redis + Lua Script
│   │   ├── booking.service.ts     <-- Luồng đặt vé 2 lớp bảo vệ
│   │   ├── event.service.ts       <-- Tính toán màu ghế Real-time (MGET)
│   │   ├── payment.service.ts     <-- Webhook thanh toán & xuất vé điện tử
│   │   └── auth.service.ts        <-- Đăng ký, Đăng nhập, băm mật khẩu bcryptjs
│   │
│   ├── controllers/               <-- Tiếp nhận HTTP Request & trả Response
│   │   ├── booking.controller.ts
│   │   ├── event.controller.ts
│   │   ├── payment.controller.ts
│   │   └── auth.controller.ts
│   │
│   ├── routes/                    <-- Khai báo đường dẫn API
│   │   ├── booking.routes.ts
│   │   ├── event.routes.ts
│   │   ├── payment.routes.ts
│   │   ├── auth.routes.ts
│   │   └── index.ts               <-- Tổng hợp tất cả router
│   │
│   └── index.ts                   <-- File khởi động Express Server
│
└── loadtests/                     <-- Kịch bản bắn tải k6
    ├── seed-bulk.ts               <-- Tạo 500 ghế & 100 test user
    ├── spike-test.js              <-- Kịch bản 1: 500 requests tranh chấp 1 ghế
    └── stress-test.js             <-- Kịch bản 2: 10.000 requests phân tán 500 ghế
```

---

## 📌 PHẦN 3: GIẢI THÍCH CHI TIẾT TỪNG DÒNG CODE QUAN TRỌNG

### 1. Thuật toán Khóa Phân tán (`src/services/redisLock.service.ts`)

File này giải quyết: Làm sao để 10.000 người vào mà chỉ 1 người lấy được chìa khóa ghế?

```typescript
// 1. HÀM GIÀNH KHÓA (acquireLock)
export const acquireLock = async (seatId: string, userId: string, ttlMilliseconds: number): Promise<boolean> => {
  const lockKey = `lock:seat:${seatId}`;
  
  const result = await redis.set(
    lockKey,            // Tên khóa, ví dụ: "lock:seat:A1"
    userId,             // Ai đang giữ chìa khóa (để không xóa nhầm của người khác)
    'PX',               // Đơn vị thời gian tính bằng mili-giây
    ttlMilliseconds,    // Sau bao lâu thì khóa tự hủy (ví dụ: 600.000ms = 10 phút)
    'NX'                // CHỈ SET NẾU CHƯA TỒN TẠI (Not Exists)
  );
  
  return result === 'OK'; // Nếu trả về 'OK' là thắng khóa, null là thua
};
```
* **Giải thích chữ 'NX':** Đây là lệnh nguyên tử của Redis. Nếu 1000 người cùng gọi lệnh này tại cùng 1 mili-giây, Redis chỉ thực thi cho đúng 1 người đầu tiên và trả về `OK`. 999 người còn lại nhận về `null` ngay lập tức mà không tốn tài nguyên DB.
* **Giải thích TTL (`PX`):** Đặt thời gian hết hạn 10 phút để phòng trường hợp khách hàng đang đặt vé bị rớt mạng, mất điện thì sau 10 phút khóa tự biến mất, không làm treo ghế vĩnh viễn (Deadlock).

```typescript
// 2. HÀM MỞ KHÓA (releaseLock) BẰNG LUA SCRIPT
export const releaseLock = async (seatId: string, userId: string): Promise<boolean> => {
  const lockKey = `lock:seat:${seatId}`;

  // Mã Lua Script chạy trực tiếp bên trong nhân Redis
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
```
* **Tại sao bắt buộc phải dùng Lua Script mà không dùng `GET` rồi `DEL` trong code TypeScript?**
  * *Tình huống nguy hiểm nếu không dùng Lua:* 
    1. User A giữ khóa. Sau 10 phút, khóa hết hạn.
    2. User B nhảy vào giành được khóa mới.
    3. Đúng lúc này luồng của User A chạy lệnh `DEL lockKey` $\rightarrow$ **User A đã vô tình xóa mất khóa của User B!**
  * *Lua Script giải quyết thế nào:* Toàn bộ đoạn code Lua trên chạy **nguyên tử (Atomic)** trong Redis. Nó kiểm tra: *"Nếu người đang giữ khóa đúng là tôi (`ARGV[1] == userId`) thì mới xóa (`del`), người khác thì tuyệt đối không được xóa"*.

---

### 2. Luồng Đặt Vé 2 Lớp Hoàn Chỉnh (`src/services/booking.service.ts`)

File này là nơi kết hợp giữa Redis Lock và PostgreSQL Transaction:

```typescript
export const bookSeat = async (userId: string, seatId: string) => {
  const LOCK_TIME_MS = 600000; // Khóa 10 phút

  // BƯỚC 1: LỚP 1 - GỌI REDIS TRANH SUẤT
  const isLocked = await acquireLock(seatId, userId, LOCK_TIME_MS);
  if (!isLocked) {
    throw new Error('Ghế này đang được người khác giao dịch. Vui lòng chọn ghế khác!');
  }

  try {
    // BƯỚC 2: KIỂM TRA NHANH XEM GHẾ ĐÃ ĐƯỢC BÁN CỐ ĐỊNH CHƯA
    const existingItem = await prisma.orderItem.findUnique({
      where: { seatId }
    });
    if (existingItem) {
      throw new Error('Ghế này đã có người mua rồi, vui lòng chọn ghế khác!');
    }

    // BƯỚC 3: LỚP 2 - GHI DỮ LIỆU BẰNG TRANSACTION (ACID)
    const order = await prisma.$transaction(async (tx) => {
      // 3.1 Tạo đơn hàng Order và chi tiết OrderItem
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

      // 3.2 Cập nhật trạng thái ghế sang SOLD
      await tx.seat.update({
        where: { id: seatId },
        data: { status: 'SOLD' }
      });

      return newOrder;
    });

    // BƯỚC 4: NHẢ KHÓA REDIS KHI ĐÃ GHI THÀNH CÔNG VÀO DB
    await releaseLock(seatId, userId);
    return order;

  } catch (error: any) {
    // NẾU CÓ BẤT KỲ LỖI GÌ XẢY RA -> BẮT BUỘC PHẢI NHẢ KHÓA REDIS ĐỂ TRẢ GHẾ
    await releaseLock(seatId, userId);

    // Bắt lỗi trùng lặp @@unique([seatId]) của Postgres
    if (
      error?.message?.includes('Ghế này đã có người mua rồi') ||
      error?.code === 'P2002' ||
      error?.message?.includes('Unique constraint failed')
    ) {
      throw new Error('Ghế này đã có người mua rồi, vui lòng chọn ghế khác!');
    }

    throw new Error('Hệ thống bận, vui lòng thử lại sau.');
  }
};
```
* **Tại sao cần Prisma Transaction (`$transaction`)?**
  * Đảm bảo tính toán vẹn: Nếu lệnh tạo `Order` thành công nhưng lệnh cập nhật `Seat` thất bại thì toàn bộ các lệnh trước đó sẽ bị **Rollback (Hủy bỏ)** như chưa từng xảy ra.

---

### 3. Tính Toán Màu Ghế Real-time (`src/services/event.service.ts`)

File này giải quyết bài toán: Làm sao vẽ sơ đồ ghế có màu Xanh (Trống), Vàng (Đang giữ), Đỏ (Đã bán)?

```typescript
export const getEventSeats = async (eventId: string) => {
  // 1. Lấy danh sách 500 ghế từ PostgreSQL
  const seats = await prisma.seat.findMany({
    where: { zone: { eventId } },
    include: { zone: true, orderItems: true }
  });

  // 2. Tạo danh sách key Redis tương ứng: ["lock:seat:id_1", "lock:seat:id_2", ...]
  const lockKeys = seats.map((seat) => `lock:seat:${seat.id}`);

  // 3. LỆNH ĐẮT GIÁ: DÙNG MGET LẤY TRẠNG THÁI CỦA 500 GHẾ CHỈ TRONG 1 LẦN GỌI MẠNG DUY NHẤT
  const lockValues = await redis.mget(lockKeys);

  // 4. Hợp nhất dữ liệu giữa Postgres và Redis
  return seats.map((seat, index) => {
    let currentStatus = 'AVAILABLE'; // Mặc định là ghế trống (Màu Xanh)

    if (seat.orderItems.length > 0 || seat.status === 'SOLD') {
      currentStatus = 'SOLD';        // Đã mua trong DB (Màu Đỏ)
    } else if (lockValues[index] !== null) {
      currentStatus = 'HOLDING';     // Đang bị giữ tạm trên Redis (Màu Vàng)
    }

    return {
      id: seat.id,
      label: `${seat.seatRow}${seat.seatNumber}`,
      status: currentStatus,
      price: seat.zone.price
    };
  });
};
```
* **Tại sao không dùng vòng lặp `for` để gọi `redis.get()` từng ghế?**
  * Nếu sự kiện có 1.000 ghế, dùng vòng lặp sẽ tốn 1.000 lần gửi request qua internet $\rightarrow$ Chậm hàng chục giây.
  * Lệnh `redis.mget()` gom tất cả 1.000 ghế gửi đi 1 lần duy nhất $\rightarrow$ Xử lý xong trong **chưa đầy 5 mili-giây**!

---

### 4. Webhook Thanh Toán & Xuất Vé Điện Tử (`src/services/payment.service.ts`)

File này đóng vai trò lắng nghe khi Cổng thanh toán (VNPay / MoMo) báo khách đã chuyển tiền xong:
- **Nếu `SUCCESS`:**
  1. Đổi `Order.status = 'PAID'`.
  2. Tạo bản ghi hóa đơn `Payment`.
  3. Tạo vé điện tử `Ticket` có mã `qrCode` (`TICKET-<orderId>-<seatId>`) để khán giả quét mã vào cổng soát vé.
  4. Giải phóng khóa Redis.
- **Nếu `FAILED` (Khách hết tiền / Hủy giao dịch):**
  1. Đổi `Order.status = 'CANCELLED'`.
  2. Xóa `OrderItem`.
  3. Cập nhật ghế về `AVAILABLE`.
  4. Xóa khóa Redis để ghế lập tức xuất hiện lại trên màn hình cho người khác mua.

---

### 5. Xác thực Người Dùng & Phân quyền (`src/services/auth.service.ts` & `auth.middleware.ts`)

- **Băm mật khẩu (`bcryptjs`):** Khi đăng ký, mật khẩu người dùng (ví dụ: `123456`) được băm thành chuỗi ký tự ngẫu nhiên một chiều kèm muối (`$2a$10$X9...`). Kể cả hacker có xem trộm cơ sở dữ liệu cũng không thể biết mật khẩu gốc là gì.
- **Mã định danh JSON Web Token (JWT):** Sau khi đăng nhập thành công, server cấp cho client một chuỗi Token có hạn 7 ngày. Mỗi khi client gọi API xem lịch sử vé (`GET /api/auth/profile`), middleware `requireAuth` sẽ kiểm tra chữ ký token bằng `JWT_SECRET`. Nếu hợp lệ mới cho xem dữ liệu.

---

## 📌 PHẦN 4: KẾT QUẢ KIỂM THỬ LOAD TEST BẰNG K6 (CON SỐ BIẾT NÓI)

Khi thầy cô hỏi: *"Em lấy bằng chứng gì để chứng minh hệ thống không bị bán trùng vé?"*, hãy trình bày 2 kết quả thực nghiệm sau:

### 1. Kịch bản Spike Test (Tranh chấp 1 ghế)
* **Kịch bản:** 100 người dùng ảo (`100 VUs`) đồng thời gửi 500 requests cùng lúc tranh chấp duy nhất ghế A1 trong vòng 0.8 giây.
* **Kết quả đo được:**
  * `successful_bookings = 1`: **Chỉ duy nhất 1 người (VU 62) mua thành công.**
  * `double_booking_detected = 0`: **Tỷ lệ trùng vé bằng 0.00%.**
  * `499/499 requests` bị từ chối hợp lệ với HTTP 400.
  * Thông lượng: **588 requests/giây**, độ trễ trung bình chỉ **89.52 ms**.

### 2. Kịch bản Stress Test (Tải nặng phân tán)
* **Kịch bản:** Tải nặng liên tục 150 người dùng ảo bắn phá liên tục hơn **10.527 requests** trong 50 giây lên toàn bộ 500 chiếc ghế.
* **Kết quả đo được:**
  * Bán sạch **500/500 ghế** không sót chiếc nào.
  * Thông lượng duy trì: **210.47 requests/giây**.
  * Không có bất kỳ lỗi sập hệ thống hoặc lỗi 500 nào (`http_req_failed = 0% lỗi server`).
  * 10.028 lượt bị từ chối vì vé đã bán hết trước đó.

---

## 📌 PHẦN 5: BỘ CÂU HỎI THƯỜNG GẶP KHI BẢO VỆ ĐATN & CÁCH TRẢ LỜI

| Câu hỏi của Thầy/Cô | Cách trả lời chuẩn chuyên gia |
|---|---|
| **1. Tại sao không dùng mỗi Database Postgres mà phải dùng thêm Redis làm gì cho phức tạp?** | *Dạ thưa thầy/cô, Database quan hệ lưu trữ dữ liệu trên ổ cứng (Disk I/O) và dùng cơ chế Connection Pool. Nếu 10.000 người cùng bấm mua, 10.000 kết nối sẽ đập vào DB làm cạn kiệt Connection Pool và treo máy chủ. Redis hoạt động hoàn toàn trên bộ nhớ RAM, lệnh `SET NX` xử lý hàng trăm nghìn thao tác/giây, đóng vai trò "người gác cổng" chặn 9.999 request ngay tại cửa, chỉ cho 1 request thắng đi vào DB, giúp DB không bao giờ bị quá tải.* |
| **2. Nếu Redis nhanh như vậy, sao không lưu luôn vé trên Redis mà vẫn cần Postgres?** | *Dạ, Redis là bộ nhớ tạm in-memory. Nếu máy chủ mất điện hoặc Redis restart đột ngột, dữ liệu có thể bị mất mát. PostgreSQL là cơ sở dữ liệu quan hệ đạt chuẩn ACID, lưu cố định trên ổ đĩa, đảm bảo hóa đơn tài chính và vé xem ca nhạc không bao giờ bị sai lệch hay biến mất.* |
| **3. Nếu khách hàng chọn ghế xong nhưng không trả tiền rồi bỏ đi thì sao?** | *Dạ, khóa Redis có tham số TTL (`PX 600000` = 10 phút). Nếu sau 10 phút khách không thanh toán, khóa trên Redis sẽ tự động tiêu hủy. Ngoài ra bảng `Order` có trường `expiresAt`. Khi đó hệ thống sẽ tự động giải phóng ghế về trạng thái `AVAILABLE` cho khán giả khác mua.* |
| **4. Tại sao lại dùng `MGET` trong API xem sơ đồ ghế?** | *Dạ, để tránh lỗi N+1 network call. Nếu sự kiện có 1.000 ghế mà dùng vòng lặp gọi từng ghế thì sẽ tốn 1.000 lượt truyền tin qua internet, gây nghẽn mạng. Lệnh `redis.mget()` cho phép gom toàn bộ 1.000 key lại và lấy trạng thái trong đúng 1 lượt truyền mạng duy nhất.* |
