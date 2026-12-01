import express from 'express';
import { 
  getUsers, 
  getAssignableUsers,
  getUserById, 
  createUser, 
  updateUser, 
  deactivateUser, 
  activateUser,
  deleteUser,
  grantPasswordReset,
  getDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment
} from '../controllers/userController';
import { protect } from '../middleware/authMiddleware';
import { authorizeRoles } from '../middleware/roleMiddleware';

const router = express.Router();

router.get('/departments', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee'), getDepartments as any);
router.get('/assignable', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee'), getAssignableUsers as any);
router.post('/departments', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager'), createDepartment as any);
router.put('/departments/:id', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager'), updateDepartment as any);
router.delete('/departments/:id', protect, authorizeRoles('SuperAdmin', 'Admin'), deleteDepartment as any);

router.route('/')
  .get(protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee'), getUsers as any)
  .post(protect, authorizeRoles('SuperAdmin', 'Admin'), createUser as any);

router.route('/:id')
  .get(protect, getUserById as any)
  .put(protect, authorizeRoles('SuperAdmin', 'Admin'), updateUser as any)
  .delete(protect, authorizeRoles('SuperAdmin', 'Admin'), deleteUser as any);

router.patch('/:id/deactivate', protect, authorizeRoles('SuperAdmin', 'Admin'), deactivateUser as any);
router.patch('/:id/activate', protect, authorizeRoles('SuperAdmin', 'Admin'), activateUser as any);
router.patch('/:id/grant-reset', protect, authorizeRoles('SuperAdmin', 'Admin'), grantPasswordReset as any);

export default router;
