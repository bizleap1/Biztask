import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { CheckSquare, Users } from 'lucide-react';
import api from '../../services/api';

interface Team {
  id: number;
  name: string;
  members: Array<{ user: { id: number; name: string } }>;
}

interface Task {
  status: string;
}

export default function TeamLeadDashboard() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.get('/teams'), api.get('/tasks')])
      .then(([teamResponse, taskResponse]) => {
        setTeams(teamResponse.data);
        setTasks(taskResponse.data);
      })
      .catch(() => setError('Unable to load your team overview.'));
  }, []);

  if (error) return <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-700">{error}</p>;
  if (!teams.length && !tasks.length) {
    return (
      <div className="space-y-4">
        <header>
          <h1 className="text-2xl font-bold text-gray-900">Team Leader</h1>
          <p className="mt-1 text-gray-500">Your team progress and workload.</p>
        </header>
        <p className="rounded-xl border bg-white p-6 text-gray-500">No teams or assigned tasks are available yet.</p>
      </div>
    );
  }

  const pending = tasks.filter(task => task.status === 'Pending').length;
  const completed = tasks.filter(task => task.status === 'Approved').length;
  const memberCount = new Set(teams.flatMap(team => team.members.map(member => member.user.id))).size;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Team Leader</h1>
        <p className="mt-1 text-gray-500">Daily progress and workload for your assigned teams.</p>
      </header>
      <section className="grid gap-4 md:grid-cols-3">
        <Metric label="Team members" value={memberCount} icon={<Users className="text-indigo-600" size={22} />} />
        <Metric label="Pending tasks" value={pending} icon={<CheckSquare className="text-amber-600" size={22} />} />
        <Metric label="Completed tasks" value={completed} icon={<CheckSquare className="text-green-600" size={22} />} />
      </section>
      <section className="rounded-xl border bg-white p-5">
        <h2 className="mb-3 font-semibold text-gray-900">Assigned teams</h2>
        <div className="divide-y">
          {teams.map(team => (
            <div key={team.id} className="flex items-center justify-between py-3">
              <span className="font-medium">{team.name}</span>
              <span className="text-sm text-gray-500">{team.members.length} members</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value, icon }: { label: string; value: number; icon: ReactNode }) {
  return (
    <div className="rounded-xl border bg-white p-5 shadow-sm">
      {icon}
      <p className="mt-3 text-sm text-gray-500">{label}</p>
      <p className="mt-1 text-3xl font-bold text-gray-900">{value}</p>
    </div>
  );
}
