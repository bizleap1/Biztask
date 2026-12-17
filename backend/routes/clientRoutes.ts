import express from 'express';
import {
  getClients,
  getClientOptions,
  getClientById,
  createClient,
  updateClient,
  deleteClient,
  addClientContact,
  deleteClientContact,
  getClientMemberships,
  addClientMembership,
  revokeClientMembership,
  startSocialOnboarding,
} from '../controllers/clientController';
import { protect } from '../middleware/authMiddleware';
import { authorizeRoles } from '../middleware/roleMiddleware';

const router = express.Router();

router.get(
  '/options',
  protect,
  authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee'),
  getClientOptions as any
);

router.route('/')
  .get(protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead'), getClients as any)
  .post(protect, authorizeRoles('SuperAdmin', 'Admin', 'Manager'), createClient as any);

router.route('/:id')
  .get(protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead'), getClientById as any)
  .put(protect, authorizeRoles('SuperAdmin', 'Admin', 'Manager'), updateClient as any)
  .delete(protect, authorizeRoles('SuperAdmin', 'Admin', 'Manager'), deleteClient as any);

router.post('/:id/social-onboarding', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead'), startSocialOnboarding as any);
router.post('/:id/contacts', protect, authorizeRoles('SuperAdmin', 'Admin', 'Manager'), addClientContact as any);
router.delete('/:id/contacts/:contactId', protect, authorizeRoles('SuperAdmin', 'Admin', 'Manager'), deleteClientContact as any);
router.get('/:id/memberships', protect, authorizeRoles('SuperAdmin', 'Admin', 'Manager'), getClientMemberships as any);
router.post('/:id/memberships', protect, authorizeRoles('SuperAdmin', 'Admin', 'Manager'), addClientMembership as any);
router.delete('/:id/memberships/:userId', protect, authorizeRoles('SuperAdmin', 'Admin', 'Manager'), revokeClientMembership as any);

export default router;
