import AdminDashboard from './dashboards/AdminDashboard';
import ManagerDashboard from './dashboards/ManagerDashboard';
import EmployeeDashboard from './dashboards/EmployeeDashboard';
import HrDashboard from './dashboards/HrDashboard';
import ClientPortal from './ClientPortal';
import OrganizationAdminDashboard from './dashboards/OrganizationAdminDashboard';
import ProjectManagerDashboard from './dashboards/ProjectManagerDashboard';
import TeamLeadDashboard from './dashboards/TeamLeadDashboard';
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
