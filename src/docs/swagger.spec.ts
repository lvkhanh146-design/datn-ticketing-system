/**
 * OpenAPI 3.0.3 Specification cho hệ thống DATN Ticketing System
 * Định nghĩa chi tiết toàn bộ các schema, parameters, request body và response
 */
export const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Hệ Thống Bán Vé Concert Chống Double-Booking - DATN API',
    version: '1.0.0',
    description: `
Tài liệu RESTful API chính thức cho Đồ án Tốt nghiệp: **Hệ thống bán vé concert chịu tải cao và chống double-booking tuyệt đối**.
- **Công nghệ cốt lõi:** Node.js, Express 5.x, TypeScript, Prisma ORM 5.x, Neon PostgreSQL Serverless, Redis Cloud (ioredis).
- **Cơ chế kiểm soát tranh chấp:** Khóa phân tán 2 lớp (Layer 1: Redis Distributed Lock + Layer 2: PostgreSQL ACID Transaction & Unique Constraint).
- **Tác giả:** Lê Vương Khánh
    `,
    contact: {
      name: 'Lê Vương Khánh',
      email: 'vuongkhanh@example.com',
    },
  },
  servers: [
    {
      url: '/',
      description: 'Máy chủ hiện tại (Local hoặc Cloud Render)',
    },
    {
      url: 'http://localhost:3000',
      description: 'Máy chủ phát triển cục bộ (Local Development Server)',
    },
  ],
  tags: [
    {
      name: 'Authentication',
      description: 'Đăng ký, Đăng nhập và Quản lý thông tin tài khoản người dùng (JWT)',
    },
    {
      name: 'Events & Seats',
      description: 'Truy vấn danh mục sự kiện và sơ đồ trạng thái ghế ngồi thời gian thực',
    },
    {
      name: 'Booking',
      description: 'Đặt giữ chỗ vé concert với cơ chế chống Race Condition 2 lớp',
    },
    {
      name: 'Payment',
      description: 'Xử lý Webhook thanh toán và cập nhật trạng thái đơn hàng / xuất vé',
    },
  ],
  paths: {
    '/api/auth/register': {
      post: {
        tags: ['Authentication'],
        summary: 'Đăng ký tài khoản người dùng mới',
        description: 'Tạo tài khoản mới với mật khẩu được băm an toàn bằng bcryptjs (salt rounds = 10). Tự động cấp mã JWT token có hiệu lực 7 ngày.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/RegisterDto',
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Đăng ký tài khoản thành công',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/AuthSuccessResponse',
                },
              },
            },
          },
          400: {
            description: 'Dữ liệu đầu vào không hợp lệ hoặc email đã tồn tại',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/ErrorResponse',
                },
              },
            },
          },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Authentication'],
        summary: 'Đăng nhập vào hệ thống',
        description: 'Xác thực email và mật khẩu bằng bcryptjs. Trả về thông tin người dùng và JWT token.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/LoginDto',
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Đăng nhập thành công',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/AuthSuccessResponse',
                },
              },
            },
          },
          401: {
            description: 'Sai email hoặc mật khẩu',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/ErrorResponse',
                },
              },
            },
          },
        },
      },
    },
    '/api/auth/profile': {
      get: {
        tags: ['Authentication'],
        summary: 'Lấy thông tin tài khoản và lịch sử đặt vé',
        description: 'Yêu cầu Bearer JWT Token ở Header. Trả về thông tin người dùng kèm toàn bộ lịch sử đơn hàng, thông tin ghế, khu vực và thanh toán.',
        security: [
          {
            BearerAuth: [],
          },
        ],
        responses: {
          200: {
            description: 'Lấy thông tin hồ sơ thành công',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/UserProfileResponse',
                },
              },
            },
          },
          401: {
            description: 'Chưa đăng nhập hoặc Token JWT không hợp lệ / hết hạn',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/ErrorResponse',
                },
              },
            },
          },
        },
      },
    },
    '/api/events': {
      get: {
        tags: ['Events & Seats'],
        summary: 'Lấy danh sách các sự kiện đang mở bán',
        description: 'Truy vấn tất cả các sự kiện có trạng thái PUBLISHED kèm thông tin các phân khu (Zones: VIP, Standard).',
        responses: {
          200: {
            description: 'Danh sách sự kiện khả dụng',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    data: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/EventDetail' },
                    },
                    total: { type: 'integer', example: 1 },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/events/{id}/seats': {
      get: {
        tags: ['Events & Seats'],
        summary: 'Lấy sơ đồ ghế và trạng thái thời gian thực',
        description: 'Truy vấn tất cả các ghế của sự kiện. Hệ thống kết hợp dữ liệu bảng Seat trong PostgreSQL và batch MGET từ Redis để gán nhãn trạng thái chính xác: AVAILABLE, HOLDING (đang được giữ) hoặc SOLD (đã bán).',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'ID định danh sự kiện (UUID)',
            schema: { type: 'string', format: 'uuid' },
          },
        ],
        responses: {
          200: {
            description: 'Sơ đồ ghế kèm trạng thái real-time',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    eventId: { type: 'string', format: 'uuid' },
                    data: {
                      type: 'array',
                      items: { $ref: '#/components/schemas/SeatRealtime' },
                    },
                    total: { type: 'integer', example: 500 },
                  },
                },
              },
            },
          },
          400: {
            description: 'Thiếu hoặc sai định dạng ID sự kiện',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/book': {
      post: {
        tags: ['Booking'],
        summary: 'Đặt giữ chỗ vé concert (Chuẩn REST API)',
        description: `
Thực thi quy trình đặt vé an toàn với cơ chế bảo vệ 2 lớp:
1. **Lớp 1 (Redis Distributed Lock):** \`SET seat:lock:{seatId} {userId} NX PX 600000\` — Chặn ngay tại tầng Cache trong micro-giây.
2. **Lớp 2 (PostgreSQL ACID Transaction):** Tạo \`Order\` trạng thái PENDING + tạo \`OrderItem\` với ràng buộc \`@@unique([seatId])\` chống trùng lặp tuyệt đối.
3. Giải phóng khóa Redis bằng Lua Script nguyên tử sau khi hoàn tất.
        `,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/BookingRequestDto',
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Đặt vé thành công, trả về đơn hàng ở trạng thái PENDING',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/BookingSuccessResponse',
                },
              },
            },
          },
          400: {
            description: 'Ghế đã bị người khác mua hoặc tài khoản không hợp lệ',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
      get: {
        tags: ['Booking'],
        summary: 'Đặt vé nhanh bằng URL Query Params (Dành cho kiểm thử Browser)',
        description: 'Hỗ trợ gọi trực tiếp từ thanh địa chỉ trình duyệt dạng: `/api/book?userId=...&seatId=...`. Trả về HTML hoặc JSON tùy header Accept.',
        parameters: [
          {
            name: 'userId',
            in: 'query',
            required: true,
            description: 'UUID của người dùng đặt vé',
            schema: { type: 'string', format: 'uuid' },
          },
          {
            name: 'seatId',
            in: 'query',
            required: true,
            description: 'UUID của chiếc ghế muốn đặt',
            schema: { type: 'string', format: 'uuid' },
          },
        ],
        responses: {
          200: {
            description: 'Đặt vé thành công (JSON hoặc HTML)',
          },
          400: {
            description: 'Thất bại do ghế đã được bán hoặc đang có tranh chấp',
          },
        },
      },
    },
    '/api/payment/webhook': {
      post: {
        tags: ['Payment'],
        summary: 'Webhook tiếp nhận kết quả thanh toán từ Cổng thanh toán',
        description: `
Cổng thanh toán (VNPAY / MoMo / Stripe giả lập) gọi endpoint này để cập nhật trạng thái đơn hàng:
- **SUCCESS:** Chuyển đơn hàng sang \`PAID\`, tạo bản ghi \`Payment\`, xuất \`Ticket\` kèm mã QR code, cập nhật ghế sang \`SOLD\`, giải phóng khóa giữ chỗ Redis.
- **FAILED:** Chuyển đơn hàng sang \`CANCELLED\`, xóa bản ghi \`OrderItem\`, trả ghế về trạng thái \`AVAILABLE\`, giải phóng khóa Redis.
- **Idempotency Guard:** Nếu đơn đã được xử lý (PAID/CANCELLED), hệ thống bỏ qua an toàn mà không chạy lại.
        `,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/PaymentWebhookDto',
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Xử lý webhook thanh toán thành công',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    message: { type: 'string', example: 'Đơn hàng đã được thanh toán và vé đã xuất thành công!' },
                    orderId: { type: 'string', format: 'uuid' },
                  },
                },
              },
            },
          },
          400: {
            description: 'Thiếu tham số hoặc dữ liệu webhook không hợp lệ',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Nhập JSON Web Token dạng: Bearer <token>',
      },
    },
    schemas: {
      RegisterDto: {
        type: 'object',
        required: ['email', 'password', 'name'],
        properties: {
          email: {
            type: 'string',
            format: 'email',
            example: 'le.vuong.khanh@example.com',
          },
          password: {
            type: 'string',
            minLength: 6,
            example: 'MatKhauBaoMat123',
          },
          name: {
            type: 'string',
            example: 'Lê Vương Khánh',
          },
        },
      },
      LoginDto: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: {
            type: 'string',
            format: 'email',
            example: 'le.vuong.khanh@example.com',
          },
          password: {
            type: 'string',
            example: 'MatKhauBaoMat123',
          },
        },
      },
      AuthSuccessResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Đăng nhập thành công!' },
          data: {
            type: 'object',
            properties: {
              user: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  email: { type: 'string', format: 'email' },
                  name: { type: 'string' },
                  createdAt: { type: 'string', format: 'date-time' },
                },
              },
              token: {
                type: 'string',
                description: 'JSON Web Token (JWT) có hiệu lực 7 ngày',
                example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
              },
            },
          },
        },
      },
      UserProfileResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              email: { type: 'string' },
              name: { type: 'string' },
              createdAt: { type: 'string', format: 'date-time' },
              orders: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    totalAmount: { type: 'number', example: 500000 },
                    status: { type: 'string', example: 'PAID' },
                    createdAt: { type: 'string', format: 'date-time' },
                    items: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          id: { type: 'string', format: 'uuid' },
                          price: { type: 'number', example: 500000 },
                          seat: {
                            type: 'object',
                            properties: {
                              seatRow: { type: 'string', example: 'A' },
                              seatNumber: { type: 'integer', example: 1 },
                              zone: {
                                type: 'object',
                                properties: {
                                  name: { type: 'string', example: 'VIP ZONE' },
                                },
                              },
                            },
                          },
                        },
                      },
                    },
                    payment: {
                      type: 'object',
                      nullable: true,
                      properties: {
                        id: { type: 'string', format: 'uuid' },
                        amount: { type: 'number', example: 500000 },
                        method: { type: 'string', example: 'VNPAY' },
                        status: { type: 'string', example: 'COMPLETED' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      EventDetail: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string', example: 'Sơn Tùng M-TP Concert Tour 2026' },
          description: { type: 'string', example: 'Đại nhạc hội bùng nổ tại SVĐ Quốc Gia Mỹ Đình' },
          startTime: { type: 'string', format: 'date-time' },
          endTime: { type: 'string', format: 'date-time' },
          status: { type: 'string', example: 'PUBLISHED' },
          zones: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', format: 'uuid' },
                name: { type: 'string', example: 'VIP Zone A' },
                capacity: { type: 'integer', example: 250 },
                price: { type: 'number', example: 1500000 },
              },
            },
          },
        },
      },
      SeatRealtime: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          seatRow: { type: 'string', example: 'A' },
          seatNumber: { type: 'integer', example: 12 },
          status: {
            type: 'string',
            enum: ['AVAILABLE', 'HOLDING', 'SOLD'],
            description: 'AVAILABLE: Còn trống; HOLDING: Đang có người giữ trong Redis; SOLD: Đã bán thành công trong DB',
            example: 'AVAILABLE',
          },
          zoneId: { type: 'string', format: 'uuid' },
        },
      },
      BookingRequestDto: {
        type: 'object',
        required: ['userId', 'seatId'],
        properties: {
          userId: {
            type: 'string',
            format: 'uuid',
            description: 'UUID của người dùng đặt vé',
            example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
          },
          seatId: {
            type: 'string',
            format: 'uuid',
            description: 'UUID của chiếc ghế muốn mua',
            example: 'f9e8d7c6-b5a4-3210-fedc-ba0987654321',
          },
        },
      },
      BookingSuccessResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string', example: 'Đặt vé thành công!' },
          data: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              userId: { type: 'string', format: 'uuid' },
              totalAmount: { type: 'number', example: 500000 },
              status: { type: 'string', example: 'PENDING' },
              expiresAt: { type: 'string', format: 'date-time' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    seatId: { type: 'string', format: 'uuid' },
                    price: { type: 'number', example: 500000 },
                  },
                },
              },
            },
          },
        },
      },
      PaymentWebhookDto: {
        type: 'object',
        required: ['orderId', 'status'],
        properties: {
          orderId: {
            type: 'string',
            format: 'uuid',
            description: 'Mã đơn hàng cần thanh toán',
            example: 'b9a8c7d6-e5f4-3210-9876-543210abcdef',
          },
          status: {
            type: 'string',
            enum: ['SUCCESS', 'FAILED'],
            description: 'Kết quả thanh toán trả về từ cổng thanh toán',
            example: 'SUCCESS',
          },
          method: {
            type: 'string',
            enum: ['VNPAY', 'MOMO', 'CREDIT_CARD'],
            example: 'VNPAY',
          },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: {
            type: 'string',
            example: 'Ghế này đã có người mua rồi, vui lòng chọn ghế khác!',
          },
        },
      },
    },
  },
};
