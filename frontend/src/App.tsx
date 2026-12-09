import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Login from './pages/Login';
import { AuthGuard } from './components/AuthGuard';
import { hasContentCalendarAccess } from './utils/roles';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Employees = lazy(() => import('./pages/Employees'));
const ChangePassword = lazy(() => import('./pages/ChangePassword'));
const Tasks = lazy(() => import('./pages/Tasks'));
const AssignTask = lazy(() => import('./pages/AssignTask'));
const MyTasks = lazy(() => import('./pages/MyTasks'));
const TaskDetails = lazy(() => import('./pages/TaskDetails'));
const ReviewSubmissions = lazy(() => import('./pages/ReviewSubmissions'));
const MyDailyReports = lazy(() => import('./pages/MyDailyReports'));
const DailyReports = lazy(() => import('./pages/DailyReports'));
const Notifications = lazy(() => import('./pages/Notifications'));
const ActivityLogs = lazy(() => import('./pages/ActivityLogs'));
const Teams = lazy(() => import('./pages/Teams'));
const ContentCalendar = lazy(() => import('./pages/ContentCalendar'));
const Settings = lazy(() => import('./pages/Settings'));
const Clients = lazy(() => import('./pages/Clients'));
const ProjectAssignments = lazy(() => import('./pages/ProjectAssignments'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Reminders = lazy(() => import('./pages/Reminders'));
const Meetings = lazy(() => import('./pages/Meetings'));
const SalesPipeline = lazy(() => import('./pages/SalesPipeline'));
const Finance = lazy(() => import('./pages/Finance'));
const Attendance = lazy(() => import('./pages/Attendance'));
const ClientPortal = lazy(() => import('./pages/ClientPortal'));

function App() {
  return (
    <Suspense fallback={
      <div role="status" aria-label="Loading page" className="grid min-h-screen place-items-center bg-[var(--color-bg-main)]">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900" />
      </div>
    }>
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
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee', 'Viewer', 'ClientUser']}>
            <Dashboard />
          </AuthGuard>
        } />
        <Route path="employees" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin']}>
            <Employees />
          </AuthGuard>
        } />
        <Route path="teams" element={<AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead']}><Teams /></AuthGuard>} />
        <Route path="clients" element={<AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead']}><Clients /></AuthGuard>} />
        <Route path="projects" element={<AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager']}><ProjectAssignments /></AuthGuard>} />
        <Route path="tasks" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead']}>
            <Tasks />
          </AuthGuard>
        } />
        <Route path="assign-task" element={
          <AuthGuard allowedRoles={['SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee', 'TeamLead', 'ProjectManager']}>
            <AssignTask />
          </AuthGuard>
        } />
        <Route path="my-tasks" element={
          <AuthGuard allowedRoles={['SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee', 'TeamLead', 'ProjectManager']}>
            <MyTasks />
          </AuthGuard>
        } />
        <Route path="tasks/:id" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee', 'Viewer']}>
            <TaskDetails />
          </AuthGuard>
        } />
        <Route path="review-submissions" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead']}>
            <ReviewSubmissions />
          </AuthGuard>
        } />
        <Route path="my-daily-reports" element={
          <AuthGuard allowedRoles={['SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee', 'TeamLead']}>
            <MyDailyReports />
          </AuthGuard>
        } />
        <Route path="daily-reports" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead']}>
            <DailyReports />
          </AuthGuard>
        } />
        <Route path="notifications" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee', 'Viewer']}>
            <Notifications />
          </AuthGuard>
        } />
        <Route path="reminders" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee']}>
            <Reminders />
          </AuthGuard>
        } />
        <Route path="activity-logs" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'Viewer']}>
            <ActivityLogs />
          </AuthGuard>
        } />

        <Route path="content-calendar" element={
          <AuthGuard allow={u => hasContentCalendarAccess(u.role, u.designation)}>
            <ContentCalendar />
          </AuthGuard>
        } />
        <Route path="settings" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee', 'Viewer']}>
            <Settings />
          </AuthGuard>
        } />
        <Route path="analytics" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager']}>
            <Analytics />
          </AuthGuard>
        } />
        <Route path="meetings" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee']}>
            <Meetings />
          </AuthGuard>
        } />
        <Route path="sales" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead']}>
            <SalesPipeline />
          </AuthGuard>
        } />
        <Route path="finance" element={<AuthGuard allowedRoles={['SuperAdmin', 'Admin']}><Finance /></AuthGuard>} />
        <Route path="attendance" element={
          <AuthGuard allowedRoles={['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee', 'Viewer']}>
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
    </Suspense>
  );
}

export default App;
