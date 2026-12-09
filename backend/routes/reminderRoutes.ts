import express from 'express';
import { protect } from '../middleware/authMiddleware';
import { authorizeRoles } from '../middleware/roleMiddleware';
import {
  getUnifiedReminders,
  getReminderTemplates,
  getReminderContacts,
  buildWhatsAppLink,
  buildEmailDraft,
} from '../controllers/reminderController';

const router = express.Router();

const STAFF_ROLES = ['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee'];

router.get('/', protect, authorizeRoles(...STAFF_ROLES), getUnifiedReminders);
router.get('/templates', protect, authorizeRoles(...STAFF_ROLES), getReminderTemplates);
router.get('/contacts', protect, authorizeRoles(...STAFF_ROLES), getReminderContacts);
router.post('/whatsapp-link', protect, authorizeRoles(...STAFF_ROLES), buildWhatsAppLink);
router.post('/email-draft', protect, authorizeRoles(...STAFF_ROLES), buildEmailDraft);

export default router;
