import { lazy } from 'react';
const AdminDashboard = lazy(() => import('./dashboards/AdminDashboard'));
const ManagerDashboard = lazy(() => import('./dashboards/ManagerDashboard'));
const EmployeeDashboard = lazy(() => import('./dashboards/EmployeeDashboard'));
const HrDashboard = lazy(() => import('./dashboards/HrDashboard'));
const ClientPortal = lazy(() => import('./ClientPortal'));
const OrganizationAdminDashboard = lazy(() => import('./dashboards/OrganizationAdminDashboard'));
const ProjectManagerDashboard = lazy(() => import('./dashboards/ProjectManagerDashboard'));
const TeamLeadDashboard = lazy(() => import('./dashboards/TeamLeadDashboard'));
import { normalizeRole } from '../utils/roles';

export default function Dashboard() {
  const user = JSON.parse(sessionStorage.getItem('user') || '{}');
  const role = normalizeRole(user.role || '');

  const renderDashboard = () => {
    switch (role) {
      case 'SuperAdmin':
        return <AdminDashboard />;
      case 'Admin':
        return <OrganizationAdminDashboard />;
      case 'OperationsManager':
      case 'Manager':
        return <ManagerDashboard />;
      case 'TeamLead':
        return <TeamLeadDashboard />;
      case 'ProjectManager':
        return <ProjectManagerDashboard />;
      case 'Employee':
      case 'SocialMediaManager':
      case 'DevEmployee':
      case 'MediaEmployee':
        return <EmployeeDashboard />;
      case 'Viewer':
        return <HrDashboard />;
      case 'ClientUser':
        return <ClientPortal />;
      default:
        return <div>Invalid Role</div>;
    }
  };

  return (
    <div className="w-full">
      {renderDashboard()}
    </div>
  );
}
