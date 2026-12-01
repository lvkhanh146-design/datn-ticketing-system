# 🚀 HƯỚNG DẪN ĐƯA HỆ THỐNG LÊN INTERNET MIỄN PHÍ (RENDER.COM)

> **Lưu ý:** Bạn **KHÔNG CẦN Docker** hay máy ảo (Virtual Machine). Render sẽ tự động tải code từ GitHub, cài đặt thư viện, biên dịch TypeScript và chạy server online 24/7!

---

## BƯỚC 1: Đẩy code lên GitHub

*(File `.gitignore` đã được tạo sẵn để bảo mật file `src/.env` và bỏ qua `node_modules/`, `k6.exe` nên bạn cứ yên tâm đẩy lên GitHub).*

1. Tạo một **Repository mới** trên [GitHub](https://github.com/new) (đặt tên ví dụ: `datn-ticketing-system`).
2. Mở Terminal tại thư mục dự án và chạy lần lượt các lệnh sau:

```powershell
git init
git add .
git commit -m "Hoan thien he thong ban ve concert chong double-booking"
git branch -M main
git remote add origin https://github.com/<TEN_GITHUB_CUA_BAN>/datn-ticketing-system.git
git push -u origin main
```

---

## BƯỚC 2: Tạo Web Service trên Render.com

1. Truy cập [https://dashboard.render.com](https://dashboard.render.com) và đăng nhập bằng **tài khoản GitHub**.
2. Bấm nút **New +** (góc trên bên phải) ➡️ chọn **Web Service**.
3. Chọn **Build and deploy from a Git repository** ➡️ **Next**.
4. Chọn repository `datn-ticketing-system` bạn vừa đẩy lên ➡️ bấm **Connect**.
5. Điền các thông số cấu hình y hệt bảng dưới đây:

| Mục | Giá trị điền vào |
|---|---|
| **Name** | `datn-ticketing-system` |
| **Region** | `Singapore (Southeast Asia)` *(Cùng khu vực với Neon DB & Redis Cloud cho nhanh nhất)* |
| **Branch** | `main` |
| **Language** | `Node` |
| **Build Command** | `npm install && npm run build` |
| **Start Command** | `npm start` |
| **Instance Type** | **Free** (`$0 / month`) |

---

## BƯỚC 3: Khai báo Biến Môi Trường (Environment Variables)

Kéo xuống phần **Environment Variables** trên Render, bấm **Add Environment Variable** và thêm đúng **4 biến** lấy từ file `src/.env` của bạn:

| Key | Value (Copy từ file `src/.env` của bạn) |
|---|---|
| `DATABASE_URL` | `postgresql://neondb_owner:...` |
| `DATABASE_URL_POOLED` | `postgresql://neondb_owner:...-pooler...` |
| `REDIS_URL` | `redis://default:...` |
| `JWT_SECRET` | `datn_ticketing_super_secret_jwt_key_2026` |

*(Không cần thêm `PORT`, Render tự cấp cổng).*

---

## BƯỚC 4: Bấm Deploy & Chờ kết quả

1. Bấm nút **Deploy Web Service**.
2. Chờ khoảng 2–3 phút để Render chạy xong `npm install && npm run build` và `npm start`.
3. Khi thấy dòng log màu xanh:
   `🚀 Server đang chạy tại: http://localhost:10000`
   `⏱️ [Expiration Worker] Đã kích hoạt chế độ tự động thu hồi vé quá hạn (chu kỳ 30s).`
4. Render sẽ cấp cho bạn một đường link công khai ở góc trên (ví dụ: **`https://datn-ticketing-system.onrender.com`**).

### 🎉 Các link bạn có thể gửi/demo trực tiếp cho Hội đồng:
- **Trang Web đặt vé Real-time:** `https://datn-ticketing-system.onrender.com/`
- **Tài liệu API Swagger UI:** `https://datn-ticketing-system.onrender.com/api-docs`

> [!TIP]
> Gói Free của Render sẽ tự ngủ nếu 15 phút không có ai truy cập. Trước giờ vào phòng bảo vệ ĐATN khoảng 5 phút, bạn chỉ cần mở link web lên 1 lần để đánh thức server dậy là chạy mượt mà suốt buổi!
