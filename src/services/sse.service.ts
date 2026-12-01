import { Response } from 'express';

/**
 * Service quản lý kết nối thời gian thực bằng Server-Sent Events (SSE)
 * Cho phép Backend chủ động đẩy (Push) trạng thái đổi màu ghế tới tất cả các trình duyệt đang mở
 */
class SseService {
  // Lưu trữ danh sách kết nối HTTP của client theo từng eventId
  private clients: Map<string, Set<Response>> = new Map();

  /**
   * Đăng ký một kết nối client mới vào kênh sự kiện
   */
  public addClient(eventId: string, res: Response) {
    if (!this.clients.has(eventId)) {
      this.clients.set(eventId, new Set());
    }

    const eventClients = this.clients.get(eventId)!;
    eventClients.add(res);

    console.log(`🔌 [SSE] Client kết nối vào Event ${eventId}. Tổng client: ${eventClients.size}`);

    // Gửi thông điệp chào mừng khởi tạo kết nối
    res.write(`data: ${JSON.stringify({ type: 'CONNECTED', message: 'Kết nối SSE thành công', timestamp: Date.now() })}\n\n`);

    // Khi client ngắt kết nối (tắt tab trình duyệt)
    res.on('close', () => {
      eventClients.delete(res);
      console.log(`🔌 [SSE] Client đã ngắt kết nối khỏi Event ${eventId}. Còn lại: ${eventClients.size}`);
      if (eventClients.size === 0) {
        this.clients.delete(eventId);
      }
    });
  }

  /**
   * Phát thông báo cập nhật trạng thái ghế (AVAILABLE / HOLDING / SOLD) tới toàn bộ client
   */
  public broadcastSeatUpdate(seatId: string, status: string) {
    if (this.clients.size === 0) {
      return;
    }

    const message = JSON.stringify({
      type: 'SEAT_UPDATED',
      seatId,
      status,
      timestamp: Date.now(),
    });

    for (const [_, clientSet] of this.clients.entries()) {
      for (const client of clientSet) {
        try {
          client.write(`data: ${message}\n\n`);
        } catch (err) {
          clientSet.delete(client);
        }
      }
    }
  }

  /**
   * Gửi gói tin heartbeat định kỳ để giữ kết nối không bị timeout
   */
  public sendHeartbeat() {
    for (const [_, clientSet] of this.clients.entries()) {
      for (const client of clientSet) {
        try {
          client.write(`: heartbeat\n\n`);
        } catch {
          clientSet.delete(client);
        }
      }
    }
  }
}

// Singleton instance
export const sseService = new SseService();

// Gửi heartbeat mỗi 25 giây để giữ thông luồng kết nối
setInterval(() => {
  sseService.sendHeartbeat();
}, 25000);
