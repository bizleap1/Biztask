import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Clock,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  Users
} from 'lucide-react';
import api from '../../services/api';
import { userService } from '../../services/userService';
import { formatDateTime } from '../../utils/dateTime';

interface TeamMember {
  user: {
    id: number;
    name: string;
    username?: string | null;
    email?: string | null;
    phone?: string | null;
    whatsappNumber?: string | null;
    role: string;
    designation?: string | null;
    isActive?: boolean;
  };
}

interface Team {
  id: number;
  name: string;
  department?: { id: number; name: string } | null;
  lead?: { id: number; name: string; role: string } | null;
  members: TeamMember[];
}

interface Task {
  id: number;
  title: string;
  category?: string;
  priority: string;
  status: string;
  deadline: string;
  clientName?: string | null;
  client?: { id: number; name: string } | null;
  project?: { id: number; name: string } | null;
  assignedToId?: number | null;
  assignedTo?: { id: number; name: string; role: string } | null;
  assignedBy?: { id: number; name: string; role: string } | null;
}

interface AssignableUser {
  id: number;
  name: string;
  role: string;
  designation?: string | null;
  departmentId?: number | null;
}

export default function TeamLeadDashboard() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [allUsers, setAllUsers] = useState<AssignableUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Member add/remove state
  const [addingTeamId, setAddingTeamId] = useState<number | null>(null);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [memberBusy, setMemberBusy] = useState(false);

  // Task filters
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('All');

  const currentUser = JSON.parse(sessionStorage.getItem('user') || '{}');
  const currentUserId = Number(currentUser?.id);

  const loadData = useCallback(async () => {
    try {
      setError('');
      const [teamRes, taskRes, userList] = await Promise.all([
        api.get('/teams'),
        api.get('/tasks'),
        userService.getAssignableUsers().catch(() => [])
      ]);
      setTeams(Array.isArray(teamRes.data) ? teamRes.data : []);
      setTasks(Array.isArray(taskRes.data) ? taskRes.data : []);
      setAllUsers(Array.isArray(userList) ? userList : []);
    } catch {
      setError('Unable to load your team overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddMember = async (teamId: number) => {
    if (!selectedUserId) return;
    setError('');
    setNotice('');
    setMemberBusy(true);
    try {
      await api.post(`/teams/${teamId}/members`, {
        userId: Number(selectedUserId),
        role: 'Member'
      });
      setAddingTeamId(null);
      setSelectedUserId('');
      setNotice('Team member added.');
      await loadData();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to add member.');
    } finally {
      setMemberBusy(false);
    }
  };

  const handleRemoveMember = async (teamId: number, userId: number, memberName: string) => {
    if (!window.confirm(`Remove ${memberName} from this team?`)) return;
    setError('');
    setNotice('');
    setMemberBusy(true);
    try {
      await api.delete(`/teams/${teamId}/members/${userId}`);
      setNotice(`Removed ${memberName} from team.`);
      await loadData();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to remove member.');
    } finally {
      setMemberBusy(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-500">Loading Team Leader Dashboard...</div>;
  }

  const now = Date.now();
  const isOverdue = (task: Task) =>
    task.status !== 'Approved' && new Date(task.deadline).getTime() < now;

  const pendingCount = tasks.filter(t => t.status === 'Pending').length;
  const inProgressCount = tasks.filter(t => t.status === 'In Progress').length;
  const submittedCount = tasks.filter(t => t.status === 'Submitted').length;
  const overdueCount = tasks.filter(isOverdue).length;
  const completedCount = tasks.filter(t => t.status === 'Approved').length;
  const completionRate = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  const uniqueMembersMap = new Map<number, TeamMember['user']>();
  teams.forEach(team => {
    team.members.forEach(({ user }) => {
      if (user.id !== currentUserId) {
        uniqueMembersMap.set(user.id, user);
      }
    });
  });
  const uniqueMembers = Array.from(uniqueMembersMap.values());

  const filteredTasks = tasks.filter(task => {
    const matchesStatus =
      statusFilter === 'All'
        ? true
        : statusFilter === 'Overdue'
        ? isOverdue(task)
        : task.status === statusFilter;
    const matchesAssignee =
      assigneeFilter === 'All'
        ? true
        : assigneeFilter === 'Unassigned'
        ? !task.assignedToId
        : String(task.assignedToId) === assigneeFilter;
    return matchesStatus && matchesAssignee;
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Team Leader</h1>
          <p className="mt-1 text-sm text-gray-500">
            Daily progress, task assignments, deadlines, and member roster for your teams.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
          <Link
            to="/assign-task"
            className="h-10 sm:h-auto justify-center inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-black text-white rounded-lg text-xs sm:text-sm font-medium hover:bg-gray-800 transition whitespace-nowrap"
          >
            <Plus size={15} /> Assign Task
          </Link>
          <Link
            to="/review-submissions"
            className="h-10 sm:h-auto justify-center inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-lg text-xs sm:text-sm font-medium hover:bg-gray-50 transition whitespace-nowrap"
          >
            <CheckSquare size={15} />
            <span className="sm:hidden">Submissions</span>
            <span className="hidden sm:inline">Review Submissions</span>
          </Link>
          <button
            type="button"
            onClick={() => void loadData()}
            className="col-span-2 sm:col-span-1 h-10 sm:h-auto justify-center inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-gray-200 text-gray-700 rounded-lg text-xs sm:text-sm font-medium hover:bg-gray-50 transition whitespace-nowrap"
          >
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded-lg bg-green-50 border border-green-200 p-3 text-sm text-green-800">
          {notice}
        </p>
      )}

      {/* KPI Metrics */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Metric
          label="Team Members"
          value={uniqueMembers.length}
          detail={`Across ${teams.length} team${teams.length === 1 ? '' : 's'}`}
          icon={<Users className="text-indigo-600" size={22} />}
        />
        <Metric
          label="Pending & Active"
          value={pendingCount + inProgressCount}
          detail={`${pendingCount} pending · ${inProgressCount} in progress`}
          icon={<Clock className="text-amber-600" size={22} />}
        />
        <Metric
          label="Review & Overdue"
          value={submittedCount + overdueCount}
          detail={`${submittedCount} submitted · ${overdueCount} overdue`}
          icon={<AlertTriangle className="text-rose-600" size={22} />}
        />
        <Metric
          label="Completed Tasks"
          value={completedCount}
          detail={`${completionRate}% completion (${tasks.length} total)`}
          icon={<CheckCircle2 className="text-green-600" size={22} />}
        />
      </section>

      {/* Assigned Teams & Member Management */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold text-gray-900">Assigned Teams & Members</h2>
          <Link
            to="/teams"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50/70 text-xs font-medium text-indigo-700 hover:bg-indigo-100 transition whitespace-nowrap"
          >
            Open Full Teams View
          </Link>
        </div>

        {teams.length === 0 ? (
          <div className="rounded-xl border bg-white p-6 text-sm text-gray-500">
            No teams are assigned to your account yet.
          </div>
        ) : (
          <div className={`grid gap-4 ${teams.length === 1 ? 'grid-cols-1' : 'lg:grid-cols-2'}`}>
            {teams.map(team => {
              const otherMembers = team.members.filter(m => m.user.id !== currentUserId);
              const memberIds = new Set(team.members.map(m => m.user.id));
              const availableToAdd = allUsers.filter(u => u.id !== currentUserId && !memberIds.has(u.id));
              const isSingleTeam = teams.length === 1;

              return (
                <div key={team.id} className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-gray-900 text-base">{team.name}</h3>
                        {team.department && (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-medium">
                            {team.department.name}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 mt-1">
                        {otherMembers.length} member{otherMembers.length === 1 ? '' : 's'}
                        {team.lead && team.lead.id !== currentUserId ? ` · Lead: ${team.lead.name}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingTeamId(addingTeamId === team.id ? null : team.id);
                        setSelectedUserId('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold transition whitespace-nowrap"
                    >
                      <UserPlus size={14} /> Add Member
                    </button>
                  </div>

                  {addingTeamId === team.id && (
                    <div className="flex flex-wrap items-center gap-2 bg-gray-50 p-3 rounded-lg border border-gray-200">
                      <select
                        className="flex-1 min-w-[180px] border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm bg-white"
                        value={selectedUserId}
                        onChange={e => setSelectedUserId(e.target.value)}
                      >
                        <option value="">Select employee to add...</option>
                        {availableToAdd.map(u => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.role}{u.designation ? ` · ${u.designation}` : ''})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedUserId || memberBusy}
                        onClick={() => handleAddMember(team.id)}
                        className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {memberBusy ? 'Adding...' : 'Add'}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setAddingTeamId(null); setSelectedUserId(''); }}
                        className="px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-600 hover:bg-white"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {otherMembers.length === 0 ? (
                    <p className="text-sm text-gray-400 py-2">No other members in this team yet.</p>
                  ) : (
                    <div className={isSingleTeam ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : 'divide-y divide-gray-100'}>
                      {otherMembers.map(({ user: member }) => {
                        const memberTasks = tasks.filter(t => t.assignedToId === member.id);
                        const memberOpen = memberTasks.filter(t => t.status !== 'Approved').length;
                        const memberDone = memberTasks.filter(t => t.status === 'Approved').length;
                        const memberOverdue = memberTasks.filter(isOverdue).length;

                        return (
                          <div
                            key={member.id}
                            className={
                              isSingleTeam
                                ? 'rounded-lg border border-gray-100 bg-gray-50/60 px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 hover:border-gray-200 transition'
                                : 'py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3'
                            }
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-white border border-gray-200 flex items-center justify-center text-xs font-bold text-gray-700 shrink-0">
                                {member.name.charAt(0)}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-gray-900 truncate">{member.name}</p>
                                <p className="text-xs text-gray-500 truncate">
                                  {member.username ? `@${member.username} · ` : ''}
                                  {member.role}
                                  {member.designation ? ` · ${member.designation}` : ''}
                                </p>
                                <p className="text-[11px] text-gray-500 truncate mt-0.5">
                                  {member.whatsappNumber || member.phone ? (
                                    <span className="font-mono text-emerald-700 mr-2">WA: +{member.whatsappNumber || member.phone}</span>
                                  ) : !['SuperAdmin', 'Admin', 'OperationsManager'].includes(member.role) ? (
                                    <span className="text-amber-600 mr-2">Phone no. not added</span>
                                  ) : null}
                                  {member.email || 'No email'}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                              {(member.whatsappNumber || member.phone) && (
                                <a
                                  href={`https://wa.me/${String(member.whatsappNumber || member.phone).replace(/[^\d]/g, '')}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition"
                                  title={`WhatsApp ${member.name}`}
                                >
                                  <MessageCircle size={14} />
                                </a>
                              )}
                              {member.email && (
                                <a
                                  href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(member.email)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                                  title={`Email ${member.name}`}
                                >
                                  <Mail size={14} />
                                </a>
                              )}
                              <span className="text-xs px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-700 whitespace-nowrap">
                                {memberOpen} open · {memberDone} done
                              </span>
                              {memberOverdue > 0 && (
                                <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-medium whitespace-nowrap">
                                  {memberOverdue} overdue
                                </span>
                              )}
                              <button
                                type="button"
                                disabled={memberBusy}
                                onClick={() => handleRemoveMember(team.id, member.id, member.name)}
                                className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                                title={`Remove ${member.name}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Detailed Team Tasks & Who Is Assigned */}
      <section className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
        <div className="p-5 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Team Tasks & Assignees</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              See who is assigned to each task, status, priority, and exact deadline.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              className="w-full sm:w-auto border border-gray-300 rounded-lg px-3 py-2 sm:py-1.5 text-xs bg-white"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Submitted">Submitted</option>
              <option value="Overdue">Overdue</option>
              <option value="Approved">Approved</option>
            </select>
            <select
              className="w-full sm:w-auto border border-gray-300 rounded-lg px-3 py-2 sm:py-1.5 text-xs bg-white"
              value={assigneeFilter}
              onChange={e => setAssigneeFilter(e.target.value)}
            >
              <option value="All">All Members</option>
              <option value="Unassigned">Unassigned</option>
              {uniqueMembers.map(m => (
                <option key={m.id} value={String(m.id)}>{m.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm min-w-[640px]">
            <thead className="bg-gray-50 text-gray-500 border-b border-gray-100 text-xs uppercase">
              <tr>
                <th className="p-3.5 font-semibold">Task</th>
                <th className="p-3.5 font-semibold">Assigned To</th>
                <th className="p-3.5 font-semibold">Assigned By</th>
                <th className="p-3.5 font-semibold">Priority</th>
                <th className="p-3.5 font-semibold">Deadline (Date & Time)</th>
                <th className="p-3.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-gray-500 text-sm">
                    No tasks match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredTasks.map(task => {
                  const overdue = isOverdue(task);
                  return (
                    <tr key={task.id} className="hover:bg-gray-50/70 transition-colors">
                      <td className="p-3.5">
                        <Link to={`/tasks/${task.id}`} className="font-semibold text-gray-900 hover:text-indigo-600">
                          {task.title}
                        </Link>
                        <p className="text-xs text-gray-500 mt-0.5">
                          {task.category || 'General'}
                          {task.client?.name || task.clientName ? ` · ${task.client?.name || task.clientName}` : ''}
                          {task.project?.name ? ` · ${task.project.name}` : ''}
                        </p>
                      </td>
                      <td className="p-3.5">
                        {task.assignedTo ? (
                          <div>
                            <p className="font-medium text-gray-900">{task.assignedTo.name}</p>
                            <p className="text-xs text-gray-500">{task.assignedTo.role}</p>
                          </div>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-xs">Unassigned</span>
                        )}
                      </td>
                      <td className="p-3.5 text-xs text-gray-600">
                        {task.assignedBy?.name || '—'}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-semibold ${
                            task.priority === 'Urgent'
                              ? 'bg-red-100 text-red-700'
                              : task.priority === 'High'
                              ? 'bg-orange-100 text-orange-700'
                              : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {task.priority}
                        </span>
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <span className={`text-xs font-medium ${overdue ? 'text-red-600' : 'text-gray-700'}`}>
                          {formatDateTime(task.deadline)}
                        </span>
                        {overdue && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-red-50 text-red-600 text-[10px] font-semibold">
                            Overdue
                          </span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            task.status === 'Approved'
                              ? 'bg-green-100 text-green-700'
                              : task.status === 'Submitted'
                              ? 'bg-purple-100 text-purple-700'
                              : task.status === 'Rejected'
                              ? 'bg-red-100 text-red-700'
                              : task.status === 'In Progress'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {task.status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Metric({
  label,
  value,
  detail,
  icon
}: {
  label: string;
  value: number;
  detail: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3.5 sm:p-5 shadow-sm h-full flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-medium text-gray-500">{label}</p>
          <p className="mt-1 text-2xl sm:text-3xl font-bold text-gray-900">{value}</p>
        </div>
        <div className="p-1.5 sm:p-2 bg-gray-50 rounded-lg shrink-0">{icon}</div>
      </div>
      <p className="mt-2 text-[11px] sm:text-xs text-gray-500">{detail}</p>
    </div>
  );
}
