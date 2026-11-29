import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import api from '../services/api';
import { normalizeRole } from '../utils/roles';

interface ProjectMember {
  userId: number;
  role: string;
  user: { id: number; name: string; role: string };
}

interface Project {
  id: number;
  name: string;
  client: { name: string };
  memberships: ProjectMember[];
}

interface StaffUser {
  id: number;
  name: string;
  role: string;
  isActive: boolean;
}

export default function ProjectAssignments() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [selectedProject, setSelectedProject] = useState('');
  const [selectedUser, setSelectedUser] = useState('');
  const [selectedRole, setSelectedRole] = useState('Member');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const role = normalizeRole(JSON.parse(sessionStorage.getItem('user') || '{}').role || '');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [projectResponse, userResponse] = await Promise.all([
        api.get('/projects'),
        api.get('/users')
      ]);
      setProjects(projectResponse.data);
      setUsers(userResponse.data.filter((user: StaffUser) =>
        user.isActive && ['ProjectManager', 'TeamLead', 'Employee'].includes(normalizeRole(user.role))
      ));
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to load project teams.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const assignMember = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedProject || !selectedUser) return;
    setSaving(true);
    setError('');
    try {
      await api.post(`/projects/${selectedProject}/members`, {
        userId: Number(selectedUser),
        role: role === 'ProjectManager' ? 'Member' : selectedRole
      });
      setSelectedUser('');
      await loadData();
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to assign this project member.');
    } finally {
      setSaving(false);
    }
  };

  const removeMember = async (projectId: number, userId: number) => {
    setError('');
    try {
      await api.delete(`/projects/${projectId}/members/${userId}`);
      await loadData();
    } catch (requestError: any) {
      setError(requestError.response?.data?.message || 'Unable to remove this project member.');
    }
  };

  if (loading) return <p className="p-8 text-center text-gray-500">Loading project teams…</p>;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">Project Teams</h1>
        <p className="mt-1 text-gray-500">Assign project managers and staff to projects.</p>
      </header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-red-700">{error}</p>}
      {role !== 'ProjectManager' && (
        <form onSubmit={assignMember} className="grid gap-3 rounded-xl border bg-white p-5 md:grid-cols-4">
          <select required value={selectedProject} onChange={event => setSelectedProject(event.target.value)} className="rounded border p-2">
            <option value="">Select project</option>
            {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
          <select required value={selectedUser} onChange={event => setSelectedUser(event.target.value)} className="rounded border p-2">
            <option value="">Select staff member</option>
            {users.map(user => <option key={user.id} value={user.id}>{user.name} · {normalizeRole(user.role)}</option>)}
          </select>
          <select value={selectedRole} onChange={event => setSelectedRole(event.target.value)} className="rounded border p-2">
            <option value="Member">Project member</option>
            <option value="Manager">Project manager</option>
          </select>
          <button disabled={saving} className="rounded bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-60">
            {saving ? 'Assigning…' : 'Assign to project'}
          </button>
        </form>
      )}
      <section className="space-y-4">
        {projects.map(project => (
          <article key={project.id} className="rounded-xl border bg-white p-5">
            <div className="mb-3">
              <h2 className="font-semibold text-gray-900">{project.name}</h2>
              <p className="text-sm text-gray-500">{project.client?.name}</p>
            </div>
            {project.memberships.length === 0 ? (
              <p className="text-sm text-gray-500">No project team assigned.</p>
            ) : (
              <ul className="divide-y">
                {project.memberships.map(member => (
                  <li key={member.userId} className="flex items-center justify-between py-2">
                    <span className="text-sm">{member.user.name} · {normalizeRole(member.user.role)}</span>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-gray-500">{member.role === 'Manager' ? 'Project manager' : 'Member'}</span>
                      {role !== 'ProjectManager' && (
                        <button onClick={() => void removeMember(project.id, member.userId)} className="text-xs text-red-600">
                          Remove
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
        {projects.length === 0 && <p className="rounded-xl border bg-white p-6 text-gray-500">No projects are available for this account.</p>}
      </section>
    </div>
  );
}
