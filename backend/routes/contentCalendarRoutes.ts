import { NextFunction, Response, Router } from 'express';
import { AuthRequest, protect } from '../middleware/authMiddleware';
import { hasContentCalendarAccess } from '../utils/rbac';
import {
  getCalendars,
  getCalendarById,
  createCalendar,
  updateCalendar,
  deleteCalendar,
  addItem,
  updateItem,
  deleteItem,
  approveItem,
  rejectItem,
  convertToTask,
  generateItems,
  exportCalendar
} from '../controllers/contentCalendarController';

const router = Router();

const authorizeContentCalendar = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Not authorized' });
  }
  if (!hasContentCalendarAccess(req.user.role, req.user.designation)) {
    return res.status(403).json({
      message: 'Content Calendar is restricted to Admins, Team Leads, and Social Media Manager designation'
    });
  }
  next();
};

// Calendar CRUD
router.get('/', protect, authorizeContentCalendar, getCalendars);
router.get('/:id', protect, authorizeContentCalendar, getCalendarById);
router.post('/', protect, authorizeContentCalendar, createCalendar);
router.put('/:id', protect, authorizeContentCalendar, updateCalendar);
router.delete('/:id', protect, authorizeContentCalendar, deleteCalendar);

// Items
router.post('/:id/items', protect, authorizeContentCalendar, addItem);
router.put('/:calId/items/:itemId', protect, authorizeContentCalendar, updateItem);
router.delete('/:calId/items/:itemId', protect, authorizeContentCalendar, deleteItem);

// Review gate
router.patch('/:calId/items/:itemId/approve', protect, authorizeContentCalendar, approveItem);
router.patch('/:calId/items/:itemId/reject', protect, authorizeContentCalendar, rejectItem);

// Convert to task
router.post('/:calId/items/:itemId/convert-to-task', protect, authorizeContentCalendar, convertToTask);

// AI generate
router.post('/:id/generate', protect, authorizeContentCalendar, generateItems);

// Export
router.get('/:id/export', protect, authorizeContentCalendar, exportCalendar);

export default router;
