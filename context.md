Bối cảnh Dự án & Quy tắc cho AI: Hệ thống Bán vé DATN

1. Tổng quan Dự án

Tên dự án: datn-ticketing-system (Đồ án Tốt nghiệp)

Mục tiêu: Xây dựng hệ thống bán vé concert hiệu năng cao, an toàn, chịu tải 10.000+ request cùng lúc mà không bị trùng vé (chống double-booking).

Tác giả: Lê Vương Khánh

2. Công nghệ sử dụng (Tech Stack)

Runtime: Node.js (v24.12.0)

Ngôn ngữ: TypeScript

Cơ sở dữ liệu: Neon Serverless PostgreSQL (Cloud)

Caching & Khóa phân tán: Redis Cloud (thông qua ioredis)

ORM: Prisma (v5.22.0)

3. Kiến trúc Cốt lõi (Bảo vệ 2 Lớp)

Lớp 1 (Người gác cổng - Kiểm soát luồng): Khóa phân tán Redis (Redis Distributed Lock). Sử dụng lệnh SET lock:seat:{id} {userId} NX PX {ttl} để đảm bảo chỉ có duy nhất 1 request khóa được ghế trong cùng một mili-giây.

Lớp 2 (Sổ cái lưu trữ): Neon PostgreSQL với Prisma. Bảng OrderItem có ràng buộc khắt khe @@unique([seatId]) để chặn tuyệt đối tình trạng double-booking ở cấp độ cơ sở dữ liệu (Đảm bảo tính ACID).

4. QUY TẮC NGHIÊM NGẶT DÀNH CHO AI AGENT (Antigravity/Cursor)

⚠️ Đọc kỹ các quy tắc này trước khi thực thi lệnh, đề xuất sửa lỗi hoặc viết code:

Xung đột tên lệnh Prisma CLI:

Môi trường local đang có xung đột tên giữa công cụ nội bộ của AI và Prisma ORM.

KHÔNG BAO GIỜ chạy trực tiếp npx prisma <command>, nó sẽ báo lỗi.

LUÔN LUÔN chạy lệnh Prisma bằng cách truyền trực tiếp chuỗi kết nối vào biến môi trường trong PowerShell và dùng phiên bản 5. Ví dụ:
$env:DATABASE_URL="<chuỗi_kết_nối_có_pooler>"; npx prisma@5 <command> --schema=prisma/schema.prisma

Cấu hình TypeScript (tsconfig.json):

Dự án đã được cấu hình chuẩn với "module": "CommonJS", "moduleResolution": "node", và "esModuleInterop": true.

KHÔNG ĐƯỢC khuyên người dùng đổi moduleResolution thành node16 hay sửa đổi file tsconfig.json. File này đã được cấu hình triệt để với "rootDir": "./src" và "ignoreDeprecations": "6.0" để ẩn các cảnh báo khắt khe mà vẫn giữ quá trình code mượt mà.

Tiêu chuẩn viết code Redis:

Sử dụng thư viện ioredis cho mọi thao tác giao tiếp với Redis.

Khi viết logic "Mở khóa" (Release Lock) trong Redis, BẮT BUỘC phải dùng Lua Script để đảm bảo tính nguyên tử (atomic) (chỉ user nào đang giữ khóa mới có quyền xóa khóa đó).

Tiêu chuẩn cấu trúc Schema Prisma:

Khi sử dụng Prisma để tạo Order, tuyệt đối KHÔNG thêm trường eventId trực tiếp vào bảng Order vì nó không tồn tại trong schema. Việc liên kết sự kiện đi theo đường vòng qua OrderItem -> Seat. Hãy luôn kiểm tra kỹ schema hiện tại trước khi tạo query.

Tiêu chuẩn Express 5.x (TypeScript):

Không sử dụng cú pháp return res.send(...) do type mismatch (Express 5 định nghĩa hàm send trả về void, không phải Response).

Cú pháp chuẩn bắt buộc: Gọi res.send(...) xong, gọi return; trên một dòng riêng biệt để ngắt luồng.

5. Tiến độ hiện tại

Đã đồng bộ thành công CSDL PostgreSQL (đã tạo 8 bảng).

Đã sinh mã Prisma Client thành công.

tsconfig.json đã cấu hình chuẩn, không còn lỗi.

Đã thiết lập kết nối Redis Cloud thành công (src/configs/redis.client.ts).

Đã hoàn thiện logic khóa phân tán trong src/services/redisLock.service.ts (có cả acquireLock và releaseLock bằng Lua Script).

Đã cấu hình Prisma client ở src/configs/prisma.client.ts.

Đã tạo luồng nghiệp vụ mua vé (Transaction + Redis lock) thành công trong src/services/booking.service.ts.

Đã tạo API test Express cơ bản ở src/index.ts và chạy test thành công không lỗi đỏ.

Đã hoàn thành Giai đoạn 1 (Tái cấu trúc mã nguồn theo chuẩn Router - Controller - Service - Middleware) và Giai đoạn 2 (Database Seeding + npm run seed).

Đã hoàn thành Giai đoạn 3 (Hoàn thiện luồng API Cốt lõi: GET /api/events, GET /api/events/:id/seats, POST /api/payment/webhook).

Đã hoàn thành Giai đoạn 4 (Xác thực & Phân quyền: jsonwebtoken, bcryptjs, API Register/Login/Profile, Auth Guard Middleware).

Đã hoàn thành Giai đoạn 5 (Kiểm thử chịu tải Load Testing với k6: Script Bulk Seeding, Kịch bản 1 Spike Test tranh chấp 1 ghế, Kịch bản 2 Stress Test phân tán 500 ghế).

Nhiệm vụ ngay bây giờ của Agent: Triển khai Giai đoạn 6 (Viết tài liệu API với Swagger/OpenAPI, vẽ sơ đồ UML Sequence & ERD chi tiết).

6. Lộ trình phát triển chi tiết (Roadmap)

Giai đoạn 1: Tái cấu trúc mã nguồn (Refactoring)

[x] Tạo controllers/ để tiếp nhận request, validate và gọi Service.

[x] Tạo routes/ định nghĩa endpoint (booking.routes.ts, index.ts).

[x] Tạo Global Error Handling Middleware bắt toàn bộ lỗi (Try/Catch).

[x] Dọn dẹp index.ts chỉ còn nhiệm vụ khởi tạo App và đăng ký Route.

Giai đoạn 2: Khởi tạo dữ liệu mẫu (Database Seeding)

[x] Tạo script prisma/seed.ts tự động sinh 1 Event, các Zone, và hàng loạt Seat (VIP-A1, v.v.).

[x] Cấu hình package.json thêm lệnh npm run seed.

Giai đoạn 3: Hoàn thiện luồng API Cốt lõi

[x] API GET /api/events: Lấy danh sách sự kiện đang mở bán.

[x] API GET /api/events/:id/seats: Tính toán trạng thái ghế (Trống, Đã bán trong Postgres, Đang giữ chỗ trong Redis).

[x] API POST /api/payment/webhook: Cập nhật đơn hàng thành PAID/CANCELLED và giải phóng Redis lock tương ứng.

Giai đoạn 4: Xác thực & Phân quyền (Auth)

[x] Tích hợp jsonwebtoken và bcryptjs.

[x] API Đăng ký & Đăng nhập (POST /api/auth/register, POST /api/auth/login).

[x] Viết Middleware Auth chặn các request không có token (GET /api/auth/profile).

Giai đoạn 5: Kiểm thử chịu tải (Load Testing) & Đánh giá hiệu năng

[x] Viết script k6 (loadtests/spike-test.js, loadtests/stress-test.js).

[x] Kịch bản 1 (Spike): Tranh chấp cùng 1 ghế, chứng minh 100% không bán trùng vé (Double-booking = 0%).

[x] Kịch bản 2 (Stress): Bắn tải cao phân tán trên hàng trăm ghế, đo thông lượng RPS và Latency p95.

[x] Viết script sinh dữ liệu tải lớn tự động (loadtests/seed-bulk.ts - npm run seed:bulk).

Giai đoạn 6, 7, 8: Giao diện, Tài liệu & Triển khai

[ ] Giai đoạn 6: Viết tài liệu API với Swagger, vẽ UML (Sequence/ERD).

[ ] Giai đoạn 7: Xây dựng Frontend (Next.js/React + Tailwind) tích hợp Socket.io/SSE để đổi màu ghế real-time.

[ ] Giai đoạn 8: Đóng gói Docker (Dockerfile, docker-compose) và triển khai lên Render/Vercel.