import { Request, Response, NextFunction } from 'express';
import { getPublishedEvents, getEventSeats } from '../services/event.service';
import { AppError } from '../middlewares/error.middleware';

/**
 * Controller: Lấy danh sách tất cả sự kiện đang mở bán
 * GET /api/events
 */
export const handleGetEvents = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const events = await getPublishedEvents();

    res.status(200).json({
      success: true,
      data: events,
      total: events.length,
    });
    return;
  } catch (error) {
    next(error);
  }
};

/**
 * Controller: Lấy danh sách ghế và trạng thái real-time theo ID sự kiện
 * GET /api/events/:id/seats
 */
export const handleGetEventSeats = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { id } = req.params;

    if (!id || typeof id !== 'string' || id.trim() === '') {
      throw new AppError('Thiếu hoặc sai định dạng ID sự kiện!', 400);
    }

    const seats = await getEventSeats(id.trim());

    res.status(200).json({
      success: true,
      eventId: id,
      data: seats,
      total: seats.length,
    });
    return;
  } catch (error) {
    next(error);
  }
};

