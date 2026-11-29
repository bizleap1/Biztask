import express from 'express';
import {
  getProjects,
  createProject,
  updateProject,
  deleteProject,
  addProjectMember,
  removeProjectMember
} from '../controllers/projectController';
import { protect } from '../middleware/authMiddleware';
import { authorizeRoles } from '../middleware/roleMiddleware';

const router = express.Router();

router.route('/')
  .get(protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'Employee'), getProjects as any)
  .post(protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager'), createProject as any);

router.route('/:id')
  .put(protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager'), updateProject as any)
  .delete(protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager'), deleteProject as any);

router.post('/:id/members', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager'), addProjectMember as any);
router.delete('/:id/members/:userId', protect, authorizeRoles('SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager'), removeProjectMember as any);

export default router;
