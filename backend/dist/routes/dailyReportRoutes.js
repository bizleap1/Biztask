"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const dailyReportController_1 = require("../controllers/dailyReportController");
const authMiddleware_1 = require("../middleware/authMiddleware");
const roleMiddleware_1 = require("../middleware/roleMiddleware");
const router = express_1.default.Router();
// Base routes
router.route('/')
    .post(authMiddleware_1.protect, (0, roleMiddleware_1.authorizeRoles)('Employee', 'DevEmployee', 'MediaEmployee', 'SocialMediaManager', 'TeamLead', 'SuperAdmin', 'Admin', 'OperationsManager'), dailyReportController_1.submitReport)
    .get(authMiddleware_1.protect, (0, roleMiddleware_1.authorizeRoles)('SuperAdmin', 'Manager'), dailyReportController_1.getAllReports);
router.get('/my', authMiddleware_1.protect, dailyReportController_1.getMyReports);
router.route('/monthly')
    .get(authMiddleware_1.protect, dailyReportController_1.getMonthlyReports)
    .post(authMiddleware_1.protect, (0, roleMiddleware_1.authorizeRoles)('Employee', 'DevEmployee', 'MediaEmployee', 'SocialMediaManager', 'TeamLead', 'ProjectManager', 'SuperAdmin', 'Admin', 'OperationsManager'), dailyReportController_1.submitMonthlyReport);
router.patch('/monthly/:key/review', authMiddleware_1.protect, (0, roleMiddleware_1.authorizeRoles)('SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead'), dailyReportController_1.reviewMonthlyReport);
router.delete('/bulk', authMiddleware_1.protect, dailyReportController_1.bulkDeleteReports);
// Specific report routes
router.route('/:id')
    .get(authMiddleware_1.protect, dailyReportController_1.getReportById)
    .put(authMiddleware_1.protect, (0, roleMiddleware_1.authorizeRoles)('Employee', 'DevEmployee', 'MediaEmployee', 'SocialMediaManager', 'TeamLead', 'SuperAdmin', 'Admin', 'OperationsManager'), dailyReportController_1.updateReport)
    .delete(authMiddleware_1.protect, dailyReportController_1.deleteReport);
// Manager actions
router.patch('/:id/review', authMiddleware_1.protect, (0, roleMiddleware_1.authorizeRoles)('SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead'), dailyReportController_1.reviewReport);
router.patch('/:id/needs-correction', authMiddleware_1.protect, (0, roleMiddleware_1.authorizeRoles)('SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead'), dailyReportController_1.markNeedsCorrection);
exports.default = router;
