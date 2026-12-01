# 📘 Tài liệu Chi tiết Kiến trúc & Logic Hệ thống Bán vé (DATN)

Tài liệu này tổng hợp toàn bộ các thay đổi kỹ thuật từ mô hình nguyên khối ban đầu sang mô hình phân tầng chuẩn doanh nghiệp (**Router – Middleware – Controller – Service – Data Layer**), giải thích cặn kẽ logic xử lý và lý do tại sao lại thiết kế như vậy.

---

## 🏛️ 1. Tổng quan Kiến trúc Phân tầng Mới

Hệ thống đã được tái cấu trúc từ một file `index.ts` duy nhất thành mô hình 5 tầng độc lập nhằm phục vụ mục tiêu **chịu tải cao, dễ mở rộng và dễ bảo trì**:

```mermaid
flowchart TD
    Client["Client / Trình duyệt / k6 Load Test"] -->|HTTP Request| Route["1. Route Layer (src/routes/)"]
    Route -->|Request đi qua| Middleware["2. Middleware Layer (src/middlewares/)"]
    Middleware -->|Hợp lệ| Controller["3. Controller Layer (src/controllers/)"]
    Controller -->|Dữ liệu đã validate| Service["4. Service Layer (src/services/)"]
    
    Service -->|Khóa phân tán & Cache| Redis["Redis Cloud (ioredis)"]
    Service -->|Truy vấn dữ liệu & Transaction ACID| Postgres["Neon PostgreSQL (Prisma)"]
    
    Service -->|Ngoại lệ / Lỗi nghiệp vụ| ErrorMiddleware["Global Error Handler"]
    ErrorMiddleware -->|Format JSON / HTML| Client
```

| Tầng | Thư mục | Trách nhiệm |
|---|---|---|
| **Route** | `src/routes/` | Định nghĩa URL, ánh xạ HTTP Method (GET, POST) tới Controller tương ứng. |
| **Middleware** | `src/middlewares/` | Tiền xử lý request (Bảo vệ đăng nhập JWT, bắt lỗi toàn cục Global Error Handler, cấm Cache trình duyệt). |
| **Controller** | `src/controllers/` | Tiếp nhận HTTP request, trích xuất và kiểm tra tính hợp lệ của tham số (`userId`, `seatId`, `email`...), gọi Service và trả về HTTP response. |
| **Service** | `src/services/` | Chứa **toàn bộ logic nghiệp vụ cốt lõi**: Khóa Redis, Giao dịch Postgres Transaction, tính toán trạng thái ghế, xử lý webhook thanh toán. |
| **Configs / DB** | `src/configs/` | Khởi tạo và quản lý kết nối Singleton tới Redis Cloud và Neon PostgreSQL. |

---

## ⚙️ 2. Chi tiết Thay đổi & Giải thích Logic Từng Module

### 🛡️ Module 1: Kiểm soát Khóa Phân tán & Đặt vé 2 Lớp (`src/services/booking.service.ts`)

#### ❓ Vấn đề cần giải quyết:
Khi 10.000 người cùng bấm mua ghế A1 trong cùng 1 giây:
- Nếu chỉ dùng Database đơn thuần $\rightarrow$ **Race condition** dẫn đến 2 người cùng mua 1 ghế (Double-booking) hoặc Database bị nghẽn (Connection Timeout).
- Nếu chỉ dùng Redis đơn thuần $\rightarrow$ Dữ liệu in-memory có thể mất khi Redis restart, không đảm bảo tính toàn vẹn (ACID) tài chính.

#### 💡 Logic giải quyết 2 Lớp:

```mermaid
sequenceDiagram
    autonumber
    actor User as Khách hàng
    participant Redis as Redis Cloud (Lớp 1)
    participant Service as Booking Service
    participant DB as Neon PostgreSQL (Lớp 2)

    User->>Service: Yêu cầu đặt ghế (seatId, userId)
    Service->>Redis: acquireLock(seatId, userId, 10 phút)
    alt Không lấy được khóa (Ghế đang bị giữ)
        Redis-->>Service: false
        Service-->>User: ❌ "Ghế này đang được người khác giao dịch"
    else Lấy khóa thành công
        Redis-->>Service: true (SET NX thành công)
        Service->>DB: Kiểm tra OrderItem xem ghế đã bán chưa
        alt Ghế đã được bán từ trước
            DB-->>Service: Đã tồn tại OrderItem
            Service->>Redis: releaseLock() giải phóng khóa
            Service-->>User: ❌ "Ghế này đã có người mua rồi"
        else Ghế chưa bán
            Service->>DB: BEGIN Transaction
            DB->>DB: INSERT Order (PENDING)
            DB->>DB: INSERT OrderItem (@@unique([seatId]))
            DB->>DB: UPDATE Seat (status = 'SOLD')
            DB->>Service: COMMIT Thành công
            Service->>Redis: releaseLock() giải phóng khóa tạm
            Service-->>User: ✅ "Đặt vé thành công!"
        end
    end
```

> **Điểm cải tiến logic quan trọng:**
> Trước đây code phụ thuộc hoàn toàn vào lỗi `P2002` của Prisma khi bị đụng `@@unique([seatId])`. Nhưng khi bọc trong `$transaction`, Prisma có thể đóng gói lại thông báo lỗi khiến so sánh chuỗi bị trượt và rơi vào lỗi mặc định *"Hệ thống bận"*. 
> **Cách sửa:** Kiểm tra tồn tại trong `OrderItem` trước khi mở transaction, kết hợp so sánh lỗi bằng `.includes()` để đảm bảo người dùng luôn nhận được thông báo chính xác: *"Ghế này đã có người mua rồi, vui lòng chọn ghế khác!"*.

---

### 🪑 Module 2: Tính toán Trạng thái Ghế Real-time (`src/services/event.service.ts`)

#### ❓ Vấn đề cần giải quyết:
Làm sao để sơ đồ ghế trên giao diện đổi màu chính xác theo thời gian thực:
- Ghế nào chưa ai chọn $\rightarrow$ Màu Xanh (`AVAILABLE`).
- Ghế nào có người **đang giữ chỗ thanh toán** (trong 10 phút) $\rightarrow$ Màu Vàng (`HOLDING`).
- Ghế nào đã **thanh toán xong** $\rightarrow$ Màu Đỏ (`SOLD`).

#### 💡 Logic giải quyết:
Một chiếc ghế không thể chỉ đọc từ Database, vì trạng thái `HOLDING` nằm trên Redis chứ chưa ghi xuống Database.

```typescript
// 1. Lấy danh sách toàn bộ ghế của sự kiện từ PostgreSQL
const seats = await prisma.seat.findMany({ ... });

// 2. Dùng lệnh MGET gom hàng trăm key Redis lại gọi trong 1 lần duy nhất (1 Network Round-trip)
const lockKeys = seats.map((seat) => `lock:seat:${seat.id}`);
const lockValues = await redis.mget(lockKeys);

// 3. Hợp nhất trạng thái
const realTimeSeats = seats.map((seat, index) => {
  if (seat.orderItems.length > 0 || seat.status === 'SOLD') {
    return { ...seat, status: 'SOLD' };       // Đã bán
  } else if (lockValues[index] !== null) {
    return { ...seat, status: 'HOLDING' };    // Đang giữ chỗ trên Redis
  } else {
    return { ...seat, status: 'AVAILABLE' };  // Ghế trống
  }
});
```

> **Tối ưu hiệu năng cao:** Tuyệt đối không dùng vòng lặp `for` để gọi `redis.get()` từng ghế (gây ra N lần gọi mạng). Lệnh `redis.mget(keys)` xử lý hàng ngàn ghế chỉ trong **vài mili-giây**.

---

### 💳 Module 3: Webhook Cổng thanh toán & Xuất vé (`src/services/payment.service.ts`)

#### ❓ Vấn đề cần giải quyết:
Khi người dùng chuyển khoản qua VNPay / MoMo, cổng thanh toán sẽ tự động gửi thông báo (Webhook) đến server để hoàn tất đơn hàng.

#### 💡 Logic giải quyết:
Hệ thống chia thành 2 kịch bản rõ ràng:

1. **Thanh toán Thành công (`SUCCESS`):**
   - Đổi `Order.status = "PAID"`.
   - Tạo bản ghi hóa đơn `Payment` lưu phương thức thanh toán.
   - **Tự động xuất vé điện tử (`Ticket`):** Tạo bản ghi vé có mã định danh duy nhất `qrCode` (`TICKET-<orderId>-<seatId>`) phục vụ việc quét mã vào cổng sau này.
   - Xóa khóa tạm thời trên Redis (vì vé đã chuyển sang trạng thái bán vĩnh viễn ở DB).
   - *Cơ chế Idempotent:* Nếu VNPay gửi webhook trùng nhiều lần, hệ thống nhận diện đơn đã `PAID` và bỏ qua, không xuất vé thừa.

2. **Thanh toán Thất bại / Khách hủy đơn (`FAILED`):**
   - Đổi `Order.status = "CANCELLED"`.
   - Xóa bản ghi `OrderItem` tương ứng.
   - Cập nhật lại `Seat.status = "AVAILABLE"`.
   - Xóa ngay khóa trên Redis để ghế lập tức mở lại cho người khác mua.

---

### 🔐 Module 4: Xác thực & Phân quyền (Auth với JWT & bcryptjs)

#### 1. Bổ sung trường mật khẩu vào Database:
- Thêm `password String?` vào model `User` trong `prisma/schema.prisma`.
- Cho phép `null` để không làm hỏng dữ liệu các user mẫu (seed data) đã tạo từ trước.

#### 2. Tại sao chọn `bcryptjs` thay vì `bcrypt`?
- Thư viện `bcrypt` gốc yêu cầu trình biên dịch C++ (node-gyp, Visual Studio Build Tools, Python) rất hay gặp lỗi cài đặt trên Windows.
- `bcryptjs` viết bằng 100% JavaScript thuần, có cùng thuật toán băm (Blowfish với `salt = 10`), bảo mật tương đương và chạy mượt mà trên mọi môi trường.

#### 3. Chu trình Xác thực JSON Web Token (JWT):

```mermaid
sequenceDiagram
    actor Client
    participant Auth as Auth Controller & Service
    participant Guard as requireAuth Middleware
    participant Protected as Protected Route (/api/auth/profile)

    Note over Client,Auth: 1. Đăng ký / Đăng nhập
    Client->>Auth: POST /api/auth/login (email, password)
    Auth->>Auth: bcrypt.compare(password, user.password)
    Auth-->>Client: Trả về Token JWT (Hiệu lực 7 ngày)

    Note over Client,Protected: 2. Truy cập API cần bảo mật
    Client->>Guard: GET /api/auth/profile (Header: Bearer <Token>)
    Guard->>Guard: jwt.verify(token, JWT_SECRET)
    alt Token không hợp lệ hoặc hết hạn
        Guard-->>Client: ❌ 401 Unauthorized
    else Token hợp lệ
        Guard->>Protected: Gắn req.user = { userId, email } và next()
        Protected-->>Client: ✅ Trả về thông tin cá nhân & lịch sử vé
    end
```

---

### 🚨 Module 5: Xử lý Lỗi Tập trung (`src/middlewares/error.middleware.ts`)

- **Class `AppError`:** Cho phép ném lỗi nghiệp vụ kèm mã HTTP status chính xác (400, 401, 404, 500).
- **Hỗ trợ đa phương thức truy cập:**
  - Nếu truy cập trực tiếp bằng thanh địa chỉ trình duyệt (`Accept: text/html`): Trả về trang HTML trực quan (`<h1>Thất bại!</h1>`).
  - Nếu gọi qua API/Postman/Frontend (`Accept: application/json`): Trả về JSON chuẩn cấu trúc `{ success: false, message, statusCode }`.
- **Tuân thủ quy tắc Express 5:** Không dùng `return res.send(...)`, thay vào đó gọi `res.send(...)` rồi `return;` trên dòng riêng biệt.

---

## 📋 3. Bảng Tổng hợp Toàn bộ Danh mục API của Hệ thống

| Nhóm chức năng | Phương thức | Đường dẫn API | Mô tả | Quyền hạn |
|---|---|---|---|---|
| **Sự kiện** | `GET` | `/api/events` | Lấy danh sách sự kiện đang mở bán | Public |
| **Sơ đồ ghế** | `GET` | `/api/events/:id/seats` | Lấy sơ đồ ghế và trạng thái real-time (`AVAILABLE`, `HOLDING`, `SOLD`) | Public |
| **Đặt vé** | `GET` / `POST` | `/api/book` | Đặt vé giữ chỗ với khóa phân tán Redis & Postgres ACID | Public (hoặc có Auth) |
| **Thanh toán** | `POST` | `/api/payment/webhook` | Webhook tiếp nhận kết quả thanh toán từ VNPay/MoMo | Public (Cổng thanh toán) |
| **Tài khoản** | `POST` | `/api/auth/register` | Đăng ký tài khoản mới kèm mật khẩu băm | Public |
| **Tài khoản** | `POST` | `/api/auth/login` | Đăng nhập hệ thống và nhận mã JWT Token | Public |
| **Tài khoản** | `GET` | `/api/auth/profile` | Xem thông tin cá nhân và lịch sử vé đã mua | **Bearer Token (Đăng nhập)** |

---

## 🎯 4. Tiến độ Kế tiếp (Roadmap)

Sau khi hoàn thành 4 giai đoạn đầu, hệ thống đã có đầy đủ nền móng API và dữ liệu. Giai đoạn tiếp theo sẽ là:
- **Giai đoạn 5: Kiểm thử Chịu tải (Load Testing với k6):**
  - Kịch bản Spike Test: 5.000 users cùng đặt 1 ghế A1 trong 1 giây $\rightarrow$ Chứng minh 100% không bao giờ có double-booking.
  - Kịch bản Stress Test: 10.000 users mua ngẫu nhiên các ghế khác nhau $\rightarrow$ Đo đạc thời gian phản hồi (Response time) và Throughput (RPS).
