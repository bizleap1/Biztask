import express from 'express';
import { 
  submitReport, 
  getAllReports, 
  getMyReports, 
  getReportById, 
  updateReport, 
  reviewReport, 
  markNeedsCorrection, 
  deleteReport,
  bulkDeleteReports,
  submitMonthlyReport,
  getMonthlyReports,
  reviewMonthlyReport
} from '../controllers/dailyReportController';
import { protect } from '../middleware/authMiddleware';
import { authorizeRoles } from '../middleware/roleMiddleware';

const router = express.Router();

// Base routes
router.route('/')
  .post(protect, authorizeRoles('Employee', 'DevEmployee', 'MediaEmployee', 'SocialMediaManager', 'TeamLead', 'SuperAdmin', 'Admin', 'OperationsManager'), submitReport as any)
  .get(protect, authorizeRoles('SuperAdmin', 'Manager'), getAllReports as any);

router.get('/my', protect, getMyReports as any);

router.route('/monthly')
  .get(protect, getMonthlyReports as any)
  .post(protect, authorizeRoles('Employee', 'DevEmployee', 'MediaEmployee', 'SocialMediaManager', 'TeamLead', 'ProjectManager', 'SuperAdmin', 'Admin', 'OperationsManager'), submitMonthlyReport as any);

router.patch('/monthly/:key/review', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead'), reviewMonthlyReport as any);

router.delete('/bulk', protect, bulkDeleteReports as any);

// Specific report routes
router.route('/:id')
  .get(protect, getReportById as any)
  .put(protect, authorizeRoles('Employee', 'DevEmployee', 'MediaEmployee', 'SocialMediaManager', 'TeamLead', 'SuperAdmin', 'Admin', 'OperationsManager'), updateReport as any)
  .delete(protect, deleteReport as any);

// Manager actions
router.patch('/:id/review', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead'), reviewReport as any);
router.patch('/:id/needs-correction', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead'), markNeedsCorrection as any);

export default router;
