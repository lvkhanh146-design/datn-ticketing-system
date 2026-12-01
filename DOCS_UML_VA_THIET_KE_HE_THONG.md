# 📐 TÀI LIỆU THIẾT KẾ KIẾN TRÚC & SƠ ĐỒ UML HỆ THỐNG
> **Đồ án Tốt nghiệp:** Xây dựng hệ thống bán vé concert chịu tải cao và chống double-booking tuyệt đối  
> **Sinh viên thực hiện:** Lê Vương Khánh  
> **Phiên bản:** 1.0 (Giai đoạn 6 - Hoàn thiện đặc tả kiến trúc)

---

## 📑 MỤC LỤC
1. [Tổng Quan Kiến Trúc Hệ Thống (System Architecture)](#1-tổng-quan-kiến-trúc-hệ-thống)
2. [Sơ Đồ Thực Thể - Liên Kết (ERD)](#2-sơ-đồ-thực-thể---liên-kết-erd)
3. [Sơ Đồ Tuần Tự (Sequence Diagrams)](#3-sơ-đồ-tuần-tự-sequence-diagrams)
   - [3.1. Luồng đặt vé 2 lớp bảo vệ (Chống Race Condition)](#31-luồng-đặt-vé-2-lớp-bảo-vệ-redis-lock--db-transaction)
   - [3.2. Luồng Webhook thanh toán & Xuất vé QR](#32-luồng-webhook-thanh-toán--xuất-vé-qr)
   - [3.3. Luồng xác thực người dùng (JWT Authentication)](#33-luồng-xác-thực-người-dùng-jwt)
4. [Sơ Đồ Dòng Dữ Liệu (Data Flow Diagram - DFD)](#4-sơ-đồ-dòng-dữ-liệu-dfd)
5. [Đặc Tả Danh Mục API & Mã Trạng Thái HTTP](#5-đặc-tả-danh-mục-api--mã-trạng-thái-http)
6. [Các Điểm Nhấn Kỹ Thuật Khi Bảo Vệ Trước Hội Đồng](#6-các-điểm-nhấn-kỹ-thuật-khi-bảo-vệ)

---

## 1. TỔNG QUAN KIẾN TRÚC HỆ THỐNG

Hệ thống được thiết kế theo mô hình **Phân tầng hướng dịch vụ (Layered Architecture)** kết hợp với cơ chế **Bộ nhớ đệm & Khóa phân tán (Distributed Lock & Cache Tier)** nhằm giải quyết bài toán nghẽn cổ chai I/O khi hàng chục nghìn người truy cập đồng thời.

```mermaid
graph TD
    subgraph Client_Tier["Client Tier (Giao diện người dùng)"]
        WebBrowser["Trình duyệt Web (Next.js / React)"]
        LoadTest["Công cụ kiểm thử tải (k6 Distributed VUs)"]
    end

    subgraph API_Gateway["Application Tier (Node.js / Express 5)"]
        Router["Express Router & Dispatcher"]
        AuthMiddleware["JWT Auth Guard"]
        Controllers["Controllers (Booking, Event, Payment, Auth)"]
        Services["Core Services (Business Logic)"]
    end

    subgraph Cache_Lock_Tier["In-Memory & Distributed Lock Tier (Redis Cloud)"]
        RedisLock["Redis Distributed Lock (SET NX PX + Lua Script)"]
        RedisState["Real-time Seat Cache (mget batch)"]
    end

    subgraph Database_Tier["Persistent Storage Tier (Neon PostgreSQL Serverless)"]
        PrismaORM["Prisma ORM (Connection Pooler)"]
        PostgresDB[(PostgreSQL Database)]
        UniqueConstraint["Constraint Engine: @@unique([seatId])"]
    end

    WebBrowser -->|HTTP/REST| Router
    LoadTest -->|10.000+ Concurrent Requests| Router
    Router --> AuthMiddleware
    AuthMiddleware --> Controllers
    Controllers --> Services
    
    Services -->|Layer 1: acquireLock / releaseLock| RedisLock
    Services -->|Truy vấn trạng thái ghế siêu tốc| RedisState
    
    Services -->|Layer 2: ACID Transaction| PrismaORM
    PrismaORM --> PostgresDB
    PostgresDB --- UniqueConstraint
```

---

## 2. SƠ ĐỒ THỰC THỂ - LIÊN KẾT (ERD)

Cơ sở dữ liệu gồm 8 thực thể được chuẩn hóa mức 3NF, thiết kế tối ưu cho nghiệp vụ bán vé sự kiện.

```mermaid
erDiagram
    USER ||--o{ ORDER : "đặt hàng (1-N)"
    EVENT ||--|{ ZONE : "phân chia khu vực (1-N)"
    ZONE ||--|{ SEAT : "chứa các ghế (1-N)"
    ORDER ||--|{ ORDER_ITEM : "chi tiết ghế mua (1-N)"
    SEAT ||--o| ORDER_ITEM : "được giữ bởi (1-1)"
    ORDER ||--o| PAYMENT : "thanh toán bởi (1-1)"
    SEAT ||--o| TICKET : "phát hành vé điện tử (1-1)"

    USER {
        uuid id PK "Khóa chính"
        string email UK "Email duy nhất đăng nhập"
        string name "Họ và tên"
        string password "Mật khẩu băm bcrypt (salt=10)"
        datetime createdAt "Ngày tạo"
        datetime updatedAt "Ngày cập nhật"
    }

    EVENT {
        uuid id PK "Khóa chính"
        string name "Tên sự kiện / Concert"
        string description "Mô tả sự kiện"
        datetime startTime "Thời gian bắt đầu"
        datetime endTime "Thời gian kết thúc"
        string status "PUBLISHED, CANCELLED, DONE"
        datetime createdAt "Ngày tạo"
        datetime updatedAt "Ngày cập nhật"
    }

    ZONE {
        uuid id PK "Khóa chính"
        uuid eventId FK "Thuộc sự kiện nào"
        string name "Tên khu vực (VIP, Standard)"
        int capacity "Sức chứa tối đa"
        decimal price "Đơn giá vé"
        datetime createdAt "Ngày tạo"
    }

    SEAT {
        uuid id PK "Khóa chính"
        uuid zoneId FK "Thuộc khu vực nào"
        string seatRow "Hàng ghế (A, B, C...)"
        int seatNumber "Số ghế (1, 2, 3...)"
        string status "AVAILABLE, RESERVED, SOLD"
    }

    ORDER {
        uuid id PK "Khóa chính"
        uuid userId FK "Người mua vé"
        decimal totalAmount "Tổng tiền đơn hàng"
        string status "PENDING, PAID, CANCELLED"
        datetime expiresAt "Hạn thanh toán (giữ chỗ 10p)"
        datetime createdAt "Ngày tạo"
        datetime updatedAt "Ngày cập nhật"
    }

    ORDER_ITEM {
        uuid id PK "Khóa chính"
        uuid orderId FK "Thuộc đơn hàng nào"
        uuid seatId FK_UK "Chốt chặn chống double-booking"
        decimal price "Giá vé tại thời điểm mua"
    }

    PAYMENT {
        uuid id PK "Khóa chính"
        uuid orderId FK_UK "Đơn hàng được thanh toán"
        decimal amount "Số tiền thanh toán"
        string method "VNPAY, MOMO, CREDIT_CARD"
        string status "COMPLETED, FAILED"
        datetime createdAt "Thời điểm giao dịch"
    }

    TICKET {
        uuid id PK "Khóa chính"
        uuid seatId FK_UK "Vé định danh cho 1 ghế duy nhất"
        string qrCode UK "Mã chuỗi QR check-in"
        string status "ACTIVE, USED, REVOKED"
        datetime issuedAt "Thời điểm xuất vé"
    }
```

### 🔑 Các ràng buộc cốt lõi bảo vệ tính toàn vẹn (Integrity Constraints)
1. **`OrderItem.@@unique([seatId])`:**  
   Đây là **chốt chặn CSDL tuyệt đối (Database-level Invariant)**. Dù có bất kỳ lỗi logic nào ở tầng ứng dụng hoặc hàng triệu request lọt qua cache, PostgreSQL sẽ lập tức từ chối lệnh `INSERT` nếu `seatId` đã tồn tại trong bất kỳ đơn hàng nào.
2. **`Seat.@@unique([zoneId, seatRow, seatNumber])`:**  
   Đảm bảo không bao giờ sinh trùng vị trí vật lý của một chiếc ghế trong cùng một khu khán đài.

---

## 3. SƠ ĐỒ TUẦN TỰ (SEQUENCE DIAGRAMS)

### 3.1. Luồng Đặt Vé 2 Lớp Bảo Vệ (Redis Lock + DB Transaction)
Kịch bản: **User A** và **User B** gửi yêu cầu mua cùng chiếc ghế `Seat_101` tại cùng một tích tắc (micro-second concurrency).

```mermaid
sequenceDiagram
    autonumber
    actor UserA as Người dùng A
    actor UserB as Người dùng B
    participant API as Express Controller
    participant Lock as Redis Lock Service
    participant Cache as Redis Cloud (RAM)
    participant DB as Neon PostgreSQL (ACID)

    par Tranh chấp đồng thời cùng 1 ghế
        UserA->>API: POST /api/book (seatId=101, userId=A)
    and
        UserB->>API: POST /api/book (seatId=101, userId=B)
    end

    critical Lớp 1: Khóa phân tán Redis (O(1))
        API->>Lock: acquireLock(seatId=101, userId=A, 600s)
        Lock->>Cache: SET seat:lock:101 A NX PX 600000
        Cache-->>Lock: OK (Thành công - Lock đã cấp cho A)
        Lock-->>API: true (A thắng khóa)

        API->>Lock: acquireLock(seatId=101, userId=B, 600s)
        Lock->>Cache: SET seat:lock:101 B NX PX 600000
        Cache-->>Lock: nil (Khóa đã có chủ sở hữu)
        Lock-->>API: false (B thua khóa)
    end

    Note over API,UserB: B bị từ chối ngay lập tức tại RAM mà KHÔNG chạm vào DB
    API-->>UserB: 400 Bad Request ("Ghế đang được người khác giao dịch!")

    critical Lớp 2: Kiểm tra & Ghi CSDL (PostgreSQL ACID Transaction)
        API->>DB: findUnique(OrderItem where seatId=101)
        DB-->>API: null (Chưa ai sở hữu)

        API->>DB: BEGIN TRANSACTION
        API->>DB: INSERT INTO "Order" (userId=A, status='PENDING')
        API->>DB: INSERT INTO "OrderItem" (orderId, seatId=101, price=500k)
        API->>DB: UPDATE "Seat" SET status='SOLD' WHERE id=101
        API->>DB: COMMIT TRANSACTION
        DB-->>API: Order Created Successfully
    end

    API->>Lock: releaseLock(seatId=101, userId=A)
    Lock->>Cache: Lua Script (EVAL if get == A then del)
    Cache-->>Lock: 1 (Đã nhả khóa an toàn)
    
    API-->>UserA: 200 OK ("Đặt vé thành công! Mã đơn: #ORD-A")
```

---

### 3.2. Luồng Webhook Thanh Toán & Xuất Vé QR

```mermaid
sequenceDiagram
    autonumber
    actor Gateway as Cổng Thanh Toán (VNPAY/MOMO)
    participant API as Payment Controller
    participant Service as Payment Service
    participant DB as Neon PostgreSQL
    participant Cache as Redis Cloud

    Gateway->>API: POST /api/payment/webhook { orderId, status: "SUCCESS" }
    API->>Service: processPaymentWebhook(payload)

    critical Idempotency Check (Chống xử lý lặp)
        Service->>DB: findUnique(Order where id=orderId)
        DB-->>Service: Order { status: "PENDING" }
        Note over Service: Nếu status đã là PAID -> Bỏ qua, trả về ngay
    end

    critical Cập nhật trạng thái & Xuất vé điện tử
        Service->>DB: BEGIN TRANSACTION
        Service->>DB: UPDATE "Order" SET status = 'PAID'
        Service->>DB: INSERT INTO "Payment" (orderId, method, status='COMPLETED')
        Service->>DB: INSERT INTO "Ticket" (seatId, qrCode='QR-ORD-101-UUID', status='ACTIVE')
        Service->>DB: UPDATE "Seat" SET status = 'SOLD'
        Service->>DB: COMMIT TRANSACTION
        DB-->>Service: Transaction Success
    end

    Service->>Cache: DEL seat:lock:{seatId}
    Cache-->>Service: OK
    
    Service-->>API: { success: true, message: "Vé đã xuất thành công" }
    API-->>Gateway: 200 OK (Xác nhận đã xử lý Webhook)
```

---

### 3.3. Luồng Xác Thực Người Dùng (JWT)

```mermaid
sequenceDiagram
    autonumber
    actor User as Khách Hàng / Browser
    participant Controller as Auth Controller
    participant Service as Auth Service
    participant DB as PostgreSQL
    participant Middleware as requireAuth Middleware

    Note over User,DB: 1. Đăng ký tài khoản (Register)
    User->>Controller: POST /api/auth/register { email, password, name }
    Controller->>Service: registerUser(email, rawPassword, name)
    Service->>Service: bcrypt.hash(rawPassword, salt=10)
    Service->>DB: INSERT INTO "User" (email, name, hashedPassword)
    DB-->>Service: User Record
    Service->>Service: jwt.sign({ userId, email }, JWT_SECRET, expiresIn='7d')
    Service-->>Controller: { user, token }
    Controller-->>User: 201 Created (Token JWT)

    Note over User,DB: 2. Truy cập tài nguyên bảo mật (Profile / Tickets)
    User->>Middleware: GET /api/auth/profile (Header: Bearer <Token>)
    Middleware->>Middleware: jwt.verify(token, JWT_SECRET)
    alt Token Hợp lệ
        Middleware->>Controller: req.user = { userId, email }
        Controller->>DB: findUnique(User with Orders + Tickets + Seats)
        DB-->>Controller: Dữ liệu lịch sử
        Controller-->>User: 200 OK (Thông tin cá nhân & vé)
    else Token Sai / Hết hạn
        Middleware-->>User: 401 Unauthorized ("Token không hợp lệ hoặc đã hết hạn!")
    end
```

---

## 4. SƠ ĐỒ DÒNG DỮ LIỆU (DFD)

### DFD Mức 0 (Context Diagram)

```mermaid
graph TD
    User["Khách hàng (User)"]
    Admin["Ban tổ chức (Admin)"]
    System["HỆ THỐNG BÁN VÉ CONCERT HIỆU NĂNG CAO"]
    PaymentGateway["Cổng thanh toán (VNPAY / Stripe)"]

    User -->|1. Yêu cầu đăng ký / đăng nhập| System
    User -->|2. Xem sự kiện & sơ đồ ghế| System
    User -->|3. Đặt giữ chỗ vé| System
    
    System -->|4. JWT Token, Sơ đồ ghế real-time| User
    System -->|5. Thông tin đơn hàng & hạn thanh toán| User
    System -->|6. Chuyển hướng thanh toán| PaymentGateway
    
    PaymentGateway -->|7. Webhook kết quả thanh toán| System
    System -->|8. Vé điện tử kèm mã QR| User

    Admin -->|9. Cấu hình sự kiện, khu vực, giá vé| System
    System -->|10. Báo cáo doanh thu & tỷ lệ lấp đầy| Admin
```

### DFD Mức 1 (Phân Rã Chức Năng)

```mermaid
graph TD
    User((Khách Hàng))
    Gateway((Cổng Thanh Toán))

    P1["1.0 Xác Thực & Phân Quyền"]
    P2["2.0 Quản Lý Sự Kiện & Sơ Đồ Ghế"]
    P3["3.0 Đặt Ghế & Kiểm Soát Tranh Chấp"]
    P4["4.0 Xử Lý Thanh Toán & Xuất Vé"]

    D_User[("D1: Bảng Users")]
    D_Event[("D2: Bảng Events/Zones/Seats")]
    D_Order[("D3: Bảng Orders/OrderItems")]
    D_Ticket[("D4: Bảng Tickets/Payments")]
    D_Redis[("D5: Redis Lock & Cache")]

    User -->|Thông tin đăng ký/đăng nhập| P1
    P1 <-->|Đọc/Ghi User Hash| D_User
    P1 -->|Trả JWT Token| User

    User -->|Yêu cầu sơ đồ ghế| P2
    P2 <-->|Đọc thông tin ghế vật lý| D_Event
    P2 <-->|Đọc trạng thái khóa phân tán| D_Redis
    P2 -->|Sơ đồ ghế kèm trạng thái real-time| User

    User -->|Yêu cầu đặt ghế| P3
    P3 <-->|Tranh chấp khóa phân tán (NX)| D_Redis
    P3 <-->|Tạo đơn PENDING & Unique Check| D_Order
    P3 -->|Đơn hàng tạm tính & Hạn thanh toán| User

    Gateway -->|Webhook kết quả thanh toán| P4
    P4 <-->|Cập nhật đơn PAID/CANCELLED| D_Order
    P4 -->|Ghi nhận thanh toán & Tạo QR| D_Ticket
    P4 -->|Giải phóng khóa| D_Redis
    P4 -->|Gửi vé QR| User
```

---

## 5. ĐẶC TẢ DANH MỤC API & MÃ TRẠNG THÁI HTTP

Toàn bộ hệ thống cung cấp 8 REST API Endpoints được chuẩn hóa:

| STT | Phương thức | Đường dẫn API | Xác thực | Mô tả nghiệp vụ |
|:---:|:---:|---|:---:|---|
| 1 | `GET` | `/api-docs` | Public | **Giao diện Swagger UI tương tác trực tiếp trên trình duyệt** |
| 2 | `GET` | `/api-docs/swagger.json` | Public | Tải file OpenAPI 3.0 đặc tả cho Postman / Swagger Editor |
| 3 | `POST` | `/api/auth/register` | Public | Đăng ký tài khoản (băm bcrypt salt=10, cấp JWT 7d) |
| 4 | `POST` | `/api/auth/login` | Public | Đăng nhập hệ thống (so sánh bcrypt, cấp JWT) |
| 5 | `GET` | `/api/auth/profile` | 🔒 JWT | Xem hồ sơ cá nhân và toàn bộ lịch sử vé đã mua |
| 6 | `GET` | `/api/events` | Public | Lấy danh sách concert đang mở bán |
| 7 | `GET` | `/api/events/:id/seats` | Public | Lấy sơ đồ ghế và trạng thái thời gian thực (AVAILABLE/HOLDING/SOLD) |
| 8 | `POST` | `/api/book` | Public | Đặt vé concert (Bảo vệ 2 lớp Redis Lock + DB Transaction) |
| 9 | `GET` | `/api/book?userId=&seatId=` | Public | Đặt vé nhanh qua thanh địa chỉ trình duyệt |
| 10 | `POST` | `/api/payment/webhook` | Public | Tiếp nhận kết quả thanh toán, xuất vé kèm mã QR |

### Bảng Ý Nghĩa Mã HTTP Status Sử Dụng Trong Hệ Thống
- `200 OK`: Xử lý thành công truy vấn hoặc giao dịch.
- `201 Created`: Tạo mới thành công tài nguyên (Đăng ký tài khoản mới).
- `400 Bad Request`: Lỗi dữ liệu đầu vào hoặc lỗi nghiệp vụ (Ghế đã bán, đang có người giữ).
- `401 Unauthorized`: Chưa truyền Bearer Token hoặc Token JWT không hợp lệ / hết hạn.
- `404 Not Found`: Không tìm thấy bản ghi (ID sự kiện, ghế hoặc đơn hàng không tồn tại).
- `500 Internal Server Error`: Lỗi máy chủ không mong muốn (Có cơ chế Global Error Middleware bắt lại).

---

## 6. CÁC ĐIỂM NHẤN KỸ THUẬT KHI BẢO VỆ

Khi hội đồng hỏi: *"Làm thế nào để hệ thống của bạn chịu được hàng nghìn người cùng ấn mua một ghế tại cùng một giây mà không bị double-booking?"*, bạn trả lời theo **3 luận điểm then chốt**:

1. **Khóa phân tán Redis (Layer 1 - Lọc tải sớm):**
   - Lệnh `SET seat:lock:{seatId} {userId} NX PX 600000` là lệnh đơn nguyên tử (Atomic). Trong cùng 1 mili-giây, Redis chỉ cho phép đúng 1 client ghi thành công.
   - Hàng nghìn request còn lại bị từ chối ngay lập tức tại RAM với độ trễ cực thấp (< 5ms), **không làm nghẽn kết nối của CSDL quan hệ**.
2. **PostgreSQL ACID & Unique Constraint (Layer 2 - Chốt chặn tối thượng):**
   - Trường hợp hy hữu khóa Redis bị hết hạn trước thời gian hoặc lỗi mạng, tầng CSDL vẫn được bảo vệ bởi ràng buộc `OrderItem.@@unique([seatId])`.
   - Engine của PostgreSQL sẽ chủ động ném lỗi vi phạm Unique Constraint `P2002`, rollback toàn bộ Transaction và bảo toàn tính toàn vẹn dữ liệu.
3. **Giải phóng khóa bằng Lua Script (Chống xóa nhầm khóa của người khác):**
   - Nếu dùng lệnh `DEL` thông thường, request A chạy quá hạn có thể vô tình xóa nhầm khóa của request B vừa mới nhận.
   - Hệ thống dùng đoạn mã Lua nguyên tử: Chỉ xóa khóa khi `redis.call('get', KEYS[1]) == ARGV[1]`.
