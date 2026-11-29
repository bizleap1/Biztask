import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Employees from './pages/Employees.tsx';
import ChangePassword from './pages/ChangePassword';
import Tasks from './pages/Tasks';
import AssignTask from './pages/AssignTask';
import MyTasks from './pages/MyTasks';
import TaskDetails from './pages/TaskDetails';
import ReviewSubmissions from './pages/ReviewSubmissions';
import MyDailyReports from './pages/MyDailyReports';
import DailyReports from './pages/DailyReports';
import Notifications from './pages/Notifications';
import ActivityLogs from './pages/ActivityLogs';
import Teams from './pages/Teams';
import ContentCalendar from './pages/ContentCalendar';
import Settings from './pages/Settings';
import Clients from './pages/Clients';
import ProjectAssignments from './pages/ProjectAssignments';
import Analytics from './pages/Analytics';
import Reminders from './pages/Reminders';
import Meetings from './pages/Meetings';
import SalesPipeline from './pages/SalesPipeline';
import Finance from './pages/Finance';
import Attendance from './pages/Attendance';
import ClientPortal from './pages/ClientPortal';
import { AuthGuard } from './components/AuthGuard';

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/change-password" element={
        <AuthGuard>
          <ChangePassword />
        </AuthGuard>
      } />
      <Route path="/" element={
        <AuthGuard>
          <Layout />
        </AuthGuard>
      }>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'Employee', 'DevEmployee', 'MediaEmployee', 'Viewer', 'ClientUser']}>
            <Dashboard />
          </AuthGuard>
        } />
        <Route path="employees" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin']}>
            <Employees />
          </AuthGuard>
        } />
        <Route path="teams" element={<AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead']}><Teams /></AuthGuard>} />
        <Route path="clients" element={<AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'Employee']}><Clients /></AuthGuard>} />
        <Route path="projects" element={<AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager']}><ProjectAssignments /></AuthGuard>} />
        <Route path="tasks" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead']}>
            <Tasks />
          </AuthGuard>
        } />
        <Route path="assign-task" element={
          <AuthGuard allowedRoles={['Employee', 'DevEmployee', 'MediaEmployee', 'TeamLead', 'ProjectManager']}>
            <AssignTask />
          </AuthGuard>
        } />
        <Route path="my-tasks" element={
          <AuthGuard allowedRoles={['Employee', 'DevEmployee', 'MediaEmployee', 'TeamLead', 'ProjectManager']}>
            <MyTasks />
          </AuthGuard>
        } />
        <Route path="tasks/:id" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'Employee', 'DevEmployee', 'MediaEmployee', 'Viewer']}>
            <TaskDetails />
          </AuthGuard>
        } />
        <Route path="review-submissions" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead']}>
            <ReviewSubmissions />
          </AuthGuard>
        } />
        <Route path="my-daily-reports" element={
          <AuthGuard allowedRoles={['Employee', 'DevEmployee', 'MediaEmployee', 'TeamLead']}>
            <MyDailyReports />
          </AuthGuard>
        } />
        <Route path="daily-reports" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead']}>
            <DailyReports />
          </AuthGuard>
        } />
        <Route path="notifications" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'Employee', 'DevEmployee', 'MediaEmployee', 'Viewer']}>
            <Notifications />
          </AuthGuard>
        } />
        <Route path="reminders" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'Employee', 'DevEmployee', 'MediaEmployee']}>
            <Reminders />
          </AuthGuard>
        } />
        <Route path="activity-logs" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'Viewer']}>
            <ActivityLogs />
          </AuthGuard>
        } />

        <Route path="content-calendar" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'MediaEmployee', 'Employee']}>
            <ContentCalendar />
          </AuthGuard>
        } />
        <Route path="settings" element={
          <AuthGuard allowedRoles={['SuperAdmin']}>
            <Settings />
          </AuthGuard>
        } />
        <Route path="analytics" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager']}>
            <Analytics />
          </AuthGuard>
        } />
        <Route path="meetings" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'Employee', 'DevEmployee', 'MediaEmployee']}>
            <Meetings />
          </AuthGuard>
        } />
        <Route path="sales" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'Employee']}>
            <SalesPipeline />
          </AuthGuard>
        } />
        <Route path="finance" element={<AuthGuard allowedRoles={['SuperAdmin', 'Admin']}><Finance /></AuthGuard>} />
        <Route path="attendance" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'Employee', 'DevEmployee', 'MediaEmployee', 'Viewer']}>
            <Attendance />
          </AuthGuard>
        } />
        <Route path="portal" element={
          <AuthGuard allowedRoles={['ClientUser']}>
            <ClientPortal />
          </AuthGuard>
        } />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
