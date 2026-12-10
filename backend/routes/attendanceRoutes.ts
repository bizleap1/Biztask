import express from 'express';
import { protect } from '../middleware/authMiddleware';
import { authorizeRoles } from '../middleware/roleMiddleware';
import {
  checkIn,
  checkOut,
  getAttendance,
  exportAttendanceCsv,
  importAttendance,
  requestLeave,
  getLeaveRequests,
  decideLeave,
  getOfficeNetworkStatus,
  registerOfficeNetwork
} from '../controllers/attendanceController';

const router = express.Router();
router.post('/check-in', protect, checkIn);
router.post('/check-out', protect, checkOut);
router.get('/', protect, getAttendance);
router.get('/export', protect, authorizeRoles('SuperAdmin', 'Admin'), exportAttendanceCsv);
router.get('/office-network', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'Manager'), getOfficeNetworkStatus);
router.post('/office-network', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'Manager'), registerOfficeNetwork);
router.post('/import', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'Manager'), importAttendance);
router.post('/leave', protect, requestLeave);
router.get('/leave', protect, getLeaveRequests);
router.post('/leave/:id/decision', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'Manager', 'TeamLead'), decideLeave);
export default router;
