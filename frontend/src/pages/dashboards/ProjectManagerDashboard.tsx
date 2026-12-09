import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, CheckSquare, Clock3 } from 'lucide-react';
import api from '../../services/api';
import { formatDateTime } from '../../utils/dateTime';

interface Project {
  id: number;
  name: string;
  status: string;
  _count?: { tasks: number };
}

interface Task {
  id: number;
  title: string;
  projectId: number | null;
  status: string;
  deadline: string;
  assignedTo?: { name: string } | null;
}

export default function ProjectManagerDashboard() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.get('/projects'), api.get('/tasks')])
      .then(([projectResponse, taskResponse]) => {
        setProjects(projectResponse.data);
        setTasks(taskResponse.data);
      })
      .catch(() => setError('Unable to load your assigned project data.'));
  }, []);

  if (error) return <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-700">{error}</p>;
  if (!projects.length && !tasks.length) {
    return (
      <div className="space-y-4">
        <header>
          <h1 className="text-2xl font-bold text-gray-900">Project Manager</h1>
          <p className="mt-1 text-gray-500">Projects assigned to you appear here.</p>
        </header>
        <p className="rounded-xl border bg-white p-6 text-gray-500">No projects are assigned to your account yet.</p>
      </div>
    );
  }

  const now = new Date();
  const overdue = tasks.filter(task =>
    task.status !== 'Approved' && new Date(task.deadline) < now
  ).length;
  const pending = tasks.filter(task => task.status === 'Pending').length;
  const metrics = [
    { label: 'Assigned projects', value: projects.length, icon: Briefcase },
    { label: 'Pending tasks', value: pending, icon: CheckSquare },
    { label: 'Overdue tasks', value: overdue, icon: Clock3 }
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Project Manager</h1>
        <p className="mt-1 text-gray-500">Progress and deadlines for projects assigned to you.</p>
      </header>
      <section className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
        {metrics.map(({ label, value, icon: Icon }, idx) => (
          <div
            key={label}
            className={`rounded-xl border bg-white p-3.5 sm:p-5 shadow-sm ${
              idx === 2 ? 'col-span-2 md:col-span-1' : ''
            }`}
          >
            <Icon className="text-indigo-600" size={20} />
            <p className="mt-2.5 sm:mt-3 text-xs sm:text-sm text-gray-500">{label}</p>
            <p className="mt-1 text-2xl sm:text-3xl font-bold text-gray-900">{value}</p>
          </div>
        ))}
      </section>
      <section className="rounded-xl border bg-white p-5">
        <h2 className="mb-3 font-semibold text-gray-900">My projects</h2>
        {projects.length === 0 ? <p className="text-sm text-gray-500">No assigned projects.</p> : (
          <div className="divide-y">
            {projects.map(project => (
              <div key={project.id} className="flex items-center justify-between py-3">
                <span className="font-medium">{project.name}</span>
                <span className="text-sm text-gray-500">
                  {project.status} · {project._count?.tasks ?? 0} tasks
                </span>
              </div>
            ))}
          </div>
        )}
        <Link to="/tasks" className="mt-4 inline-block text-sm font-medium text-indigo-600">View project tasks</Link>
      </section>
      {tasks.length > 0 && (
        <section className="rounded-xl border bg-white p-5">
          <h2 className="mb-3 font-semibold text-gray-900">Upcoming & Recent Deadlines</h2>
          <div className="divide-y">
            {tasks.slice(0, 6).map(task => (
              <div key={task.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div>
                  <Link to={`/tasks/${task.id}`} className="font-medium text-gray-900 hover:text-indigo-600">{task.title}</Link>
                  <p className="text-xs text-gray-500">Assignee: {task.assignedTo?.name || 'Unassigned'} · {task.status}</p>
                </div>
                <span className={`text-xs font-medium ${task.status !== 'Approved' && new Date(task.deadline) < now ? 'text-red-600' : 'text-gray-600'}`}>
                  {formatDateTime(task.deadline)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
