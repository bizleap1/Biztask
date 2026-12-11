import express from 'express';
import {
  getTeams,
  createTeam,
  updateTeam,
  deleteTeam,
  addTeamMember,
  removeTeamMember,
  getTeamStructure,
  saveTeamStructure,
  resetTeamStructure,
} from '../controllers/teamController';
import { protect } from '../middleware/authMiddleware';
import { authorizeRoles } from '../middleware/roleMiddleware';

const router = express.Router();

router.get('/', protect, authorizeRoles('SuperAdmin', 'Manager', 'TeamLead', 'Employee'), getTeams as any);
router.get('/structure', protect, authorizeRoles('SuperAdmin', 'Manager', 'TeamLead', 'Employee'), getTeamStructure as any);
router.put('/structure', protect, authorizeRoles('SuperAdmin', 'Admin'), saveTeamStructure as any);
router.delete('/structure', protect, authorizeRoles('SuperAdmin', 'Admin'), resetTeamStructure as any);
router.post('/', protect, authorizeRoles('SuperAdmin', 'Manager'), createTeam as any);
router.put('/:id', protect, authorizeRoles('SuperAdmin', 'Manager'), updateTeam as any);
router.delete('/:id', protect, authorizeRoles('SuperAdmin', 'Manager'), deleteTeam as any);
router.post('/:id/members', protect, authorizeRoles('SuperAdmin', 'Manager', 'TeamLead'), addTeamMember as any);
router.delete('/:id/members/:userId', protect, authorizeRoles('SuperAdmin', 'Manager', 'TeamLead'), removeTeamMember as any);

export default router;
