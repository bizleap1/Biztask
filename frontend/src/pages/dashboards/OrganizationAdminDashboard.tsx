import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, CheckSquare, Users } from 'lucide-react';
import api from '../../services/api';
import AttendanceMonitoringPanel from '../../components/AttendanceMonitoringPanel';

interface DashboardData {
  employees: number;
  activeEmployees: number;
  projects: number;
  activeProjects: number;
  pendingTasks: number;
}

export default function OrganizationAdminDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api.get('/users'),
      api.get('/projects'),
      api.get('/tasks')
    ]).then(([users, projects, tasks]) => {
      const tasksList = tasks.data as Array<{ status: string }>;
      setData({
        employees: users.data.length,
        activeEmployees: users.data.filter((user: { isActive: boolean }) => user.isActive).length,
        projects: projects.data.length,
        activeProjects: projects.data.filter((project: { status: string }) => project.status === 'Active').length,
        pendingTasks: tasksList.filter(task => task.status === 'Pending').length
      });
    }).catch(() => setError('Unable to load organization metrics.'));
  }, []);

  if (error) return <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-700">{error}</p>;
  if (!data) return <p className="p-8 text-center text-gray-500">Loading organization overview…</p>;

  const metrics = [
    { label: 'Employees', value: data.employees, detail: `${data.activeEmployees} active`, icon: Users, href: '/employees' },
    { label: 'Projects', value: data.projects, detail: `${data.activeProjects} active`, icon: Briefcase, href: '/clients' },
    { label: 'Pending tasks', value: data.pendingTasks, detail: 'Across the organization', icon: CheckSquare, href: '/tasks' }
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Organization Admin</h1>
        <p className="mt-1 text-gray-500">People, projects, and approvals for your organization.</p>
      </header>
      <section className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
        {metrics.map(({ label, value, detail, icon: Icon, href }, idx) => (
          <Link
            key={label}
            to={href}
            className={`rounded-xl border bg-white p-3.5 sm:p-5 shadow-sm transition hover:shadow-md flex flex-col justify-between ${
              idx === 2 ? 'col-span-2 md:col-span-1' : ''
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs sm:text-sm font-medium text-gray-500">{label}</p>
                <p className="mt-1 text-2xl sm:text-3xl font-bold text-gray-900">{value}</p>
                <p className="mt-1.5 sm:mt-2 text-[11px] sm:text-xs text-gray-500">{detail}</p>
              </div>
              <Icon className="text-indigo-600 shrink-0" size={20} />
            </div>
          </Link>
        ))}
      </section>

      <AttendanceMonitoringPanel />
    </div>
  );
}
