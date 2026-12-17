import { lazy, Suspense, useEffect, useState } from 'react';
import { Outlet, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, CheckSquare, FileText, Settings, LogOut, Users, Activity, Menu, X, Calendar, Briefcase, BarChart3, BellRing, TrendingUp, WalletCards, Clock, AlertCircle } from 'lucide-react';
import Logo from './Logo';
import { hasContentCalendarAccess, normalizeRole } from '../utils/roles';
import { authService } from '../services/authService';
import api, { clearApiGetCache } from '../services/api';

const NotificationBell = lazy(() => import('./NotificationBell'));

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const userStr = sessionStorage.getItem('user');
  const user = JSON.parse(userStr || '{}');
  const role = normalizeRole(user.role || '');
  const requiresContactPrompt = ['Employee', 'TeamLead'].includes(role);
  const [missingContact, setMissingContact] = useState<boolean>(
    requiresContactPrompt && (!user.whatsappNumber || !user.email)
  );

  useEffect(() => {
    if (!userStr || !requiresContactPrompt) {
      setMissingContact(false);
      return;
    }
    let active = true;
    const syncContactStatus = async () => {
      try {
        const me = await authService.getMe();
        if (!active || !me) return;
        const stored = JSON.parse(sessionStorage.getItem('user') || '{}');
        sessionStorage.setItem(
          'user',
          JSON.stringify({
            ...stored,
            email: me.email,
            whatsappNumber: me.whatsappNumber,
            phone: me.phone,
          })
        );
        setMissingContact(!me.whatsappNumber || !me.email);
      } catch {
        // Ignore transient network errors
      }
    };
    void syncContactStatus();

    const handleUserUpdated = () => {
      const latest = JSON.parse(sessionStorage.getItem('user') || '{}');
      setMissingContact(!latest.whatsappNumber || !latest.email);
    };
    window.addEventListener('bizleap-user-updated', handleUserUpdated);
    return () => {
      active = false;
      window.removeEventListener('bizleap-user-updated', handleUserUpdated);
    };
  }, [requiresContactPrompt, userStr]);

  useEffect(() => {
    if (!userStr) return;
    // Prefetch all relevant route chunks in idle time so tab switching renders in 0ms
    const timer = window.setTimeout(() => {
      if (role === 'ClientUser') {
        void import('../pages/ClientPortal');
        return;
      }
      void import('../pages/Attendance');
      void import('../pages/Settings');
      void import('../pages/Reminders');
      void import('../pages/Notifications');
      void import('../pages/Meetings');
      void import('../pages/TaskDetails');
      if (['SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead'].includes(role)) {
        void import('../pages/Tasks');
        void import('../pages/ReviewSubmissions');
        void import('../pages/DailyReports');
        void import('../pages/Teams');
        void import('../pages/Clients');
        void import('../pages/ActivityLogs');
        void import('../pages/Employees');
        void import('../pages/Analytics');
        void import('../pages/ContentCalendar');
      }
      if (['Employee', 'SocialMediaManager', 'TeamLead', 'ProjectManager'].includes(role)) {
        void import('../pages/MyTasks');
        void import('../pages/MyDailyReports');
        void import('../pages/AssignTask');
      }
      if (['SuperAdmin', 'Admin'].includes(role)) {
        void import('../pages/Finance');
        void import('../pages/SalesPipeline');
        void import('../pages/ProjectAssignments');
      }
    }, 250);

    // Keep Render API container warm while a user actively has a visible portal tab open
    const keepAlive = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void api.get('/ping').catch(() => {});
      }
    }, 4 * 60 * 1000);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(keepAlive);
    };
  }, [role, userStr]);

  if (!userStr) {
    return <Navigate to="/login" replace />;
  }

  const handleLogout = async () => {
    try {
      const { default: api } = await import('../services/api');
      await api.post('/auth/logout');
    } catch (error) {
      console.error('Logout error', error);
    }
    clearApiGetCache();
    sessionStorage.removeItem('user');
    navigate('/login');
  };

  return (
    <div className="flex h-[100dvh] bg-[var(--color-brand-gray-light)] text-[var(--color-brand-black)] overflow-hidden">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`fixed md:static inset-y-0 left-0 z-50 w-64 bg-[var(--color-bg-card)] flex flex-col transition-transform duration-300 ease-in-out ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
        <div className="h-16 px-6 flex justify-between items-center shrink-0">
          <Link to="/" className="text-xl font-extrabold flex items-center gap-2 text-[var(--color-text-main)] tracking-tight">
            <Logo className="w-8 h-8" />
            BizLeap
          </Link>
          <button className="md:hidden text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]" onClick={() => setSidebarOpen(false)}>
            <X size={24} />
          </button>
        </div>

        <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
          {(() => {
            const getLinkClass = (path: string) => {
              const isActive = location.pathname.startsWith(path);
              return `flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors font-medium text-sm ${isActive ? 'bg-gray-100 text-[var(--color-text-main)]' : 'text-[var(--color-text-muted)] hover:bg-gray-50 hover:text-[var(--color-text-main)]'}`;
            };
            return (
              <>
                {role !== 'ClientUser' && (
                  <Link to="/dashboard" className={getLinkClass('/dashboard')} onClick={() => setSidebarOpen(false)}>
                    <Home size={18} /> Dashboard
                  </Link>
                )}
          {(['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead'].includes(role)) && (
            <>
              <Link to="/tasks" className={getLinkClass('/tasks')} onClick={() => setSidebarOpen(false)}>
                <CheckSquare size={18} /> Tasks Overview
              </Link>
              <Link to="/review-submissions" className={getLinkClass('/review-submissions')} onClick={() => setSidebarOpen(false)}>
                <CheckSquare size={18} /> Review Submissions
              </Link>
              <Link to="/daily-reports" className={getLinkClass('/daily-reports')} onClick={() => setSidebarOpen(false)}>
                <FileText size={18} /> Daily Reports
              </Link>
              <Link to="/meetings" className={getLinkClass('/meetings')} onClick={() => setSidebarOpen(false)}>
                <Calendar size={18} /> Meetings
              </Link>
            </>
          )}
          {hasContentCalendarAccess(role, user.designation) && (
            <Link to="/content-calendar" className={getLinkClass('/content-calendar')} onClick={() => setSidebarOpen(false)}>
              <Calendar size={18} /> Content Calendar
            </Link>
          )}
          {(['SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee', 'TeamLead', 'ProjectManager'].includes(role)) && (
            <>
              <Link to="/my-tasks" className={getLinkClass('/my-tasks')} onClick={() => setSidebarOpen(false)}>
                <CheckSquare size={18} /> My Tasks
              </Link>
              <Link to="/assign-task" className={getLinkClass('/assign-task')} onClick={() => setSidebarOpen(false)}>
                <CheckSquare size={18} /> Assign Task
              </Link>
              <Link to="/my-daily-reports" className={getLinkClass('/my-daily-reports')} onClick={() => setSidebarOpen(false)}>
                <FileText size={18} /> My Daily Reports
              </Link>
              {role !== 'TeamLead' && role !== 'ProjectManager' && (
                <Link to="/meetings" className={getLinkClass('/meetings')} onClick={() => setSidebarOpen(false)}>
                  <Calendar size={18} /> Meetings
                </Link>
              )}
            </>
          )}
          {(['SuperAdmin', 'Admin'].includes(role)) && (
            <>
              <Link to="/employees" className={getLinkClass('/employees')} onClick={() => setSidebarOpen(false)}>
                <Users size={18} /> Employees
              </Link>
              <Link to="/analytics" className={getLinkClass('/analytics')} onClick={() => setSidebarOpen(false)}>
                <BarChart3 size={18} /> Analytics
              </Link>
            </>
          )}
          {(['SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead'].includes(role)) && (
            <Link to="/teams" className={getLinkClass('/teams')} onClick={() => setSidebarOpen(false)}>
              <Users size={18} /> Teams
            </Link>
          )}
          {(['SuperAdmin', 'Admin', 'OperationsManager', 'Viewer'].includes(role)) && (
            <Link to="/activity-logs" className={getLinkClass('/activity-logs')} onClick={() => setSidebarOpen(false)}>
              <Activity size={18} /> Activity Logs
            </Link>
          )}
          {role !== 'ClientUser' && (
            <Link to="/settings" className={getLinkClass('/settings')} onClick={() => setSidebarOpen(false)}>
              <Settings size={18} /> Settings
            </Link>
          )}
          {(['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee', 'DevEmployee', 'MediaEmployee'].includes(role)) && (
            <Link to="/reminders" className={getLinkClass('/reminders')} onClick={() => setSidebarOpen(false)}>
              <BellRing size={18} /> Reminders
            </Link>
          )}
          {(['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead'].includes(role)) && (
            <Link to="/clients" className={getLinkClass('/clients')} onClick={() => setSidebarOpen(false)}>
              <Briefcase size={18} /> Clients
            </Link>
          )}
          {(['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead'].includes(role)) && (
            <Link to="/sales" className={getLinkClass('/sales')} onClick={() => setSidebarOpen(false)}>
              <TrendingUp size={18} /> Sales Pipeline
            </Link>
          )}
          {(['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager'].includes(role)) && (
            <Link to="/projects" className={getLinkClass('/projects')} onClick={() => setSidebarOpen(false)}>
              <Briefcase size={18} /> Project Teams
            </Link>
          )}
          {(['SuperAdmin', 'Admin'].includes(role)) && (
            <Link to="/finance" className={getLinkClass('/finance')} onClick={() => setSidebarOpen(false)}>
              <WalletCards size={18} /> Finance
            </Link>
          )}
          {role !== 'ClientUser' && (
            <Link to="/attendance" className={getLinkClass('/attendance')} onClick={() => setSidebarOpen(false)}>
              <Clock size={18} /> Attendance
            </Link>
          )}
          {role === 'ClientUser' && (
            <Link to="/portal" className={getLinkClass('/portal')} onClick={() => setSidebarOpen(false)}>
              <Briefcase size={18} /> Client Portal
            </Link>
          )}
              </>
            );
          })()}
        </nav>

        <div className="p-4 bg-[var(--color-bg-main)]/30">
          {(() => {
            const displayName =
              role === 'SuperAdmin' && (!user.name || /^parth\s*admin$/i.test(String(user.name).trim()))
                ? 'Super Admin'
                : user.name || 'User';
            return (
              <div className="flex items-center gap-3 mb-4 px-2">
                <div className="w-9 h-9 rounded-full bg-[var(--color-brand-black)] flex items-center justify-center text-[var(--color-brand-white)] font-bold shadow-sm">
                  {displayName.charAt(0)}
                </div>
                <div>
                  <p className="text-sm font-medium">{displayName}</p>
                  <p className="text-xs text-gray-500">{role.replace(/([a-z])([A-Z])/g, '$1 $2') || 'Role'}</p>
                </div>
              </div>
            );
          })()}
          <button 
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-red-600 font-medium text-sm hover:bg-red-50 transition-colors"
          >
            <LogOut size={18} /> Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden w-full min-w-0 bg-[var(--color-bg-main)]">
        <header className="h-14 sm:h-16 bg-[var(--color-bg-card)] flex items-center px-3.5 sm:px-4 md:px-8 justify-between gap-2 shrink-0 border-b border-gray-100 md:border-b-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button className="md:hidden p-1.5 -ml-1.5 rounded-lg text-[var(--color-text-muted)] hover:bg-gray-100 hover:text-[var(--color-text-main)] shrink-0" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
              <Menu size={22} />
            </button>
            <h2 className="text-base sm:text-lg font-bold text-[var(--color-text-main)] truncate">
              {role === 'ClientUser' ? 'Client Portal' : `${role.replace(/([a-z])([A-Z])/g, '$1 $2')} Portal`}
            </h2>
          </div>
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
              {role !== 'ClientUser' && (
                <Suspense fallback={<span className="inline-block h-9 w-9" />}>
                  <NotificationBell />
                </Suspense>
              )}
          </div>
        </header>
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 sm:p-6 md:p-8">
          {missingContact && !location.pathname.startsWith('/settings') && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-amber-900">
              <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm">
                <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  Please add your <strong>Working WhatsApp Number &amp; Gmail</strong> so Admins and Team Leads can reach you.
                </span>
              </div>
              <Link
                to="/settings"
                className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Update in Settings &rarr;
              </Link>
            </div>
          )}
          <Outlet />
        </div>
      </main>
    </div>
  );
}
