import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Columns3,
  Eye,
  FileText,
  Flame,
  Layers,
  Pencil,
  Play,
  Plus,
  Search,
  Table2,
  Tag,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { taskService } from '../services/taskService';
import { normalizeRole } from '../utils/roles';
import { formatDateTime, toDateTimeLocalInput, toIsoFromDateTimeInput } from '../utils/dateTime';
import { getCategoriesForDept } from '../utils/taskCategories';

type NotionViewMode = 'grouped' | 'board' | 'all' | 'load';

interface NotionTasksWorkspaceProps {
  title: string;
  subtitle?: string;
  tasks: any[];
  employees: any[];
  departments: Array<{ id: number; name: string }>;
  projects?: Array<{ id: number; name: string }>;
  loading: boolean;
  realtimeStatusText?: string;
  allowCreate?: boolean;
  allowBulkDelete?: boolean;
  defaultView?: NotionViewMode;
  initialStatusFilter?: string;
  initialOverdueOnly?: boolean;
  onRefresh: () => Promise<void> | void;
  onOpenFullCreateModal?: (prefill?: { departmentId?: string; projectId?: string }) => void;
  onEditFullTask?: (task: any) => void;
  headerActions?: ReactNode;
}

const STATUS_META: Record<string, { dot: string; pill: string }> = {
  Pending: { dot: 'bg-amber-500', pill: 'bg-amber-50 text-amber-800 border-amber-200' },
  'In Progress': { dot: 'bg-blue-500', pill: 'bg-blue-50 text-blue-800 border-blue-200' },
  Submitted: { dot: 'bg-purple-500', pill: 'bg-purple-50 text-purple-800 border-purple-200' },
  Approved: { dot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  Rejected: { dot: 'bg-red-500', pill: 'bg-red-50 text-red-800 border-red-200' },
};

const PRIORITY_PILL: Record<string, string> = {
  Low: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Medium: 'bg-amber-50 text-amber-800 border-amber-200',
  High: 'bg-orange-50 text-orange-800 border-orange-200',
  Urgent: 'bg-rose-100 text-rose-800 border-rose-200',
};

const STATUS_COLUMNS = ['Pending', 'In Progress', 'Submitted', 'Approved', 'Rejected'];

const defaultDeadlineInput = () => {
  const dt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  dt.setHours(18, 0, 0, 0);
  return toDateTimeLocalInput(dt.toISOString());
};

export default function NotionTasksWorkspace({
  title,
  subtitle,
  tasks,
  employees,
  departments,
  projects = [],
  loading,
  realtimeStatusText,
  allowCreate = true,
  allowBulkDelete = false,
  defaultView = 'grouped',
  initialStatusFilter = '',
  initialOverdueOnly = false,
  onRefresh,
  onOpenFullCreateModal,
  onEditFullTask,
  headerActions,
}: NotionTasksWorkspaceProps) {
  const navigate = useNavigate();
  const currentUser = JSON.parse(sessionStorage.getItem('user') || '{}');
  const currentRole = normalizeRole(currentUser.role || '');
  const canManageStatusDirectly = ['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager'].includes(currentRole);
  const isTeamLead = currentRole === 'TeamLead';
  const isEmployeeAssigner = currentRole === 'Employee' || currentRole === 'SocialMediaManager';
  const isProjectManager = currentRole === 'ProjectManager';

  const [viewMode, setViewMode] = useState<NotionViewMode>(defaultView);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter);
  const [deptFilter, setDeptFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(initialOverdueOnly);

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [editingDueTaskId, setEditingDueTaskId] = useState<number | null>(null);
  const [editingDueValue, setEditingDueValue] = useState('');
  const [editingDescTaskId, setEditingDescTaskId] = useState<number | null>(null);
  const [editingDescValue, setEditingDescValue] = useState('');

  // Inline "+ New task" row state (keyed by groupKey or 'all')
  const [inlineAddGroup, setInlineAddGroup] = useState<string | null>(null);
  const [inlineCreating, setInlineCreating] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [inlineDraft, setInlineDraft] = useState({
    title: '',
    description: '',
    departmentId: '',
    projectId: '',
    category: '',
    assignedToId: '',
    priority: 'Medium',
    deadline: defaultDeadlineInput(),
  });

  const canEditTaskRecord = (task: any) => {
    if (canManageStatusDirectly) return true;
    if (task.status === 'Approved') return false;
    return task.assignedById === currentUser.id || task.assignedBy?.id === currentUser.id;
  };

  const canDeleteTaskRecord = (task: any) => {
    if (['SuperAdmin', 'Admin', 'OperationsManager'].includes(currentRole)) return true;
    return (
      task.status !== 'Approved' &&
      (task.assignedById === currentUser.id || task.assignedBy?.id === currentUser.id)
    );
  };

  const getAssignableForDept = (deptId?: number | string | null) =>
    employees.filter((emp) => {
      if (emp.isActive === false) return false;
      if (deptId && emp.departmentId && Number(emp.departmentId) !== Number(deptId)) return false;
      if (isEmployeeAssigner) {
        const empRole = normalizeRole(emp.role || '');
        return empRole === 'Employee' || empRole === 'SocialMediaManager';
      }
      return true;
    });

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter && t.status !== statusFilter) return false;
      if (deptFilter && Number(t.departmentId) !== Number(deptFilter)) return false;
      if (assigneeFilter) {
        if (assigneeFilter === 'unassigned' && t.assignedToId) return false;
        if (assigneeFilter !== 'unassigned' && Number(t.assignedToId) !== Number(assigneeFilter)) return false;
      }
      if (overdueOnly && (t.status === 'Approved' || new Date(t.deadline).getTime() >= Date.now())) {
        return false;
      }
      if (q) {
        const hay = `${t.title || ''} ${t.category || ''} ${t.department?.name || ''} ${t.project?.name || ''} ${t.assignedTo?.name || ''} ${t.client?.name || t.clientName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, statusFilter, deptFilter, assigneeFilter, overdueOnly, search]);

  // Group by Project (when project present) else Department
  const groupedSections = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        kind: 'project' | 'department';
        projectId?: number;
        departmentId?: number;
        tasks: any[];
      }
    >();

    // Seed empty department groups so admins/employees can create directly inside any department even when empty
    for (const dept of departments) {
      if (deptFilter && Number(deptFilter) !== dept.id) continue;
      const key = `dept-${dept.id}`;
      map.set(key, {
        key,
        label: dept.name,
        kind: 'department',
        departmentId: dept.id,
        tasks: [],
      });
    }

    for (const t of filteredTasks) {
      if (t.projectId && t.project?.name) {
        const key = `proj-${t.projectId}`;
        const existing = map.get(key);
        if (existing) {
          existing.tasks.push(t);
        } else {
          map.set(key, {
            key,
            label: t.project.name,
            kind: 'project',
            projectId: t.projectId,
            departmentId: t.departmentId,
            tasks: [t],
          });
        }
      } else {
        const deptId = t.departmentId || 0;
        const key = `dept-${deptId}`;
        const existing = map.get(key);
        if (existing) {
          existing.tasks.push(t);
        } else {
          map.set(key, {
            key,
            label: t.department?.name || 'General Tasks',
            kind: 'department',
            departmentId: deptId || undefined,
            tasks: [t],
          });
        }
      }
    }

    // Remove empty Management department unless it has tasks
    return Array.from(map.values()).filter(
      (g) => g.tasks.length > 0 || !/management/i.test(g.label)
    );
  }, [filteredTasks, departments, deptFilter]);

  const loadPerPerson = useMemo(() => {
    const byPerson = new Map<
      string,
      {
        id: string;
        name: string;
        role: string;
        total: number;
        active: number;
        overdue: number;
        approved: number;
      }
    >();
    const now = Date.now();

    for (const t of filteredTasks) {
      const id = t.assignedToId ? String(t.assignedToId) : 'unassigned';
      const existing = byPerson.get(id) || {
        id,
        name: t.assignedTo?.name || 'Unassigned',
        role: t.assignedTo?.role || '—',
        total: 0,
        active: 0,
        overdue: 0,
        approved: 0,
      };
      existing.total++;
      if (t.status === 'Approved') existing.approved++;
      else {
        existing.active++;
        if (t.deadline && new Date(t.deadline).getTime() < now) existing.overdue++;
      }
      byPerson.set(id, existing);
    }
    return Array.from(byPerson.values()).sort((a, b) => b.active - a.active || b.total - a.total);
  }, [filteredTasks]);

  const handleInlineFieldUpdate = async (task: any, patch: Record<string, any>) => {
    try {
      await taskService.updateTask(task.id, {
        title: task.title,
        description: task.description,
        category: task.category,
        assignedToId: task.assignedToId,
        priority: task.priority,
        deadline: task.deadline,
        proofRequired: task.proofRequired,
        proofType: task.proofType,
        clientVisible: task.clientVisible,
        ...patch,
      });
      await onRefresh();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Unable to update task.');
    }
  };

  const handleStatusChange = async (task: any, nextStatus: string) => {
    try {
      if (canManageStatusDirectly) {
        await taskService.updateTask(task.id, {
          title: task.title,
          description: task.description,
          category: task.category,
          assignedToId: task.assignedToId,
          priority: task.priority,
          deadline: task.deadline,
          proofRequired: task.proofRequired,
          proofType: task.proofType,
          clientVisible: task.clientVisible,
          status: nextStatus,
        });
      } else {
        await taskService.updateTaskStatus(task.id, nextStatus);
      }
      await onRefresh();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Unable to change status.');
    }
  };

  const openInlineAdd = (groupKey: string, defaultDeptId?: number, defaultProjectId?: number) => {
    const fallbackDept =
      defaultDeptId ||
      departments.find((d) => !/management/i.test(d.name))?.id ||
      departments[0]?.id ||
      '';
    const deptName = departments.find((d) => d.id === Number(fallbackDept))?.name;
    const cats = getCategoriesForDept(deptName);

    setInlineAddGroup(groupKey);
    setInlineError(null);
    setInlineDraft({
      title: '',
      description: '',
      departmentId: String(fallbackDept),
      projectId: defaultProjectId ? String(defaultProjectId) : '',
      category: cats[0] || 'Other',
      assignedToId: '',
      priority: 'Medium',
      deadline: defaultDeadlineInput(),
    });
  };

  const submitInlineCreate = async () => {
    if (!inlineDraft.title.trim()) {
      setInlineError('Task name is required.');
      return;
    }
    if (!inlineDraft.departmentId) {
      setInlineError('Please select a department.');
      return;
    }
    if (!inlineDraft.deadline) {
      setInlineError('Due date & time is required.');
      return;
    }
    if (isProjectManager && !inlineDraft.projectId) {
      setInlineError('Project managers must select a project.');
      return;
    }

    setInlineCreating(true);
    setInlineError(null);
    try {
      await taskService.createTask({
        title: inlineDraft.title.trim(),
        description: inlineDraft.description.trim() || inlineDraft.title.trim(),
        departmentId: Number(inlineDraft.departmentId),
        projectId: inlineDraft.projectId ? Number(inlineDraft.projectId) : undefined,
        category: inlineDraft.category || 'Other',
        assignedToId: inlineDraft.assignedToId ? Number(inlineDraft.assignedToId) : undefined,
        priority: inlineDraft.priority,
        deadline: toIsoFromDateTimeInput(inlineDraft.deadline),
        proofRequired: true,
      });
      setInlineAddGroup(null);
      await onRefresh();
    } catch (err: any) {
      setInlineError(err?.response?.data?.message || 'Failed to assign task.');
    } finally {
      setInlineCreating(false);
    }
  };

  const saveInlineDescription = async (task: any) => {
    const trimmed = editingDescValue.trim();
    const nextDescription = trimmed || task.title;
    setEditingDescTaskId(null);
    if (nextDescription === (task.description || '').trim()) return;
    await handleInlineFieldUpdate(task, { description: nextDescription });
  };

  const handleBulkDelete = async () => {
    if (!selectedIds.length) return;
    if (!confirm(`Delete ${selectedIds.length} selected task(s)?`)) return;
    try {
      await taskService.bulkDeleteTasks(selectedIds);
      setSelectedIds([]);
      await onRefresh();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to delete tasks.');
    }
  };

  const handleDeleteSingle = async (taskId: number) => {
    if (!confirm('Delete this task?')) return;
    try {
      await taskService.deleteTask(taskId);
      await onRefresh();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to delete task.');
    }
  };

  const renderStatusCell = (task: any) => {
    const meta = STATUS_META[task.status] || { dot: 'bg-gray-400', pill: 'bg-gray-100 text-gray-700 border-gray-200' };
    const isMyPending =
      (task.assignedToId === currentUser.id || task.assignedTo?.id === currentUser.id) &&
      task.status === 'Pending';

    if (canManageStatusDirectly || isTeamLead) {
      return (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-xs font-medium ${meta.pill}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dot}`} />
          <select
            value={task.status}
            onChange={(e) => void handleStatusChange(task, e.target.value)}
            className="bg-transparent border-none outline-none focus:ring-0 text-xs font-medium cursor-pointer pr-1 py-0"
          >
            {STATUS_COLUMNS.map((st) => (
              <option key={st} value={st} className="bg-white text-gray-900">
                {st}
              </option>
            ))}
          </select>
        </div>
      );
    }

    return (
      <div className="inline-flex items-center gap-1.5 flex-wrap">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-medium ${meta.pill}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
          {task.status}
        </span>
        {isMyPending && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void handleStatusChange(task, 'In Progress');
            }}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-gray-900 hover:bg-gray-700 text-white text-[10px] font-semibold"
            title="Start task"
          >
            <Play size={9} /> Start
          </button>
        )}
      </div>
    );
  };

  const renderInlineAddRow = (groupKey: string, isTableMode: boolean) => {
    const deptName = departments.find((d) => d.id === Number(inlineDraft.departmentId))?.name;
    const cats = getCategoriesForDept(deptName);
    const assignable = getAssignableForDept(inlineDraft.departmentId);

    if (isTableMode) {
      return (
        <tr className="bg-indigo-50/40 border-b border-indigo-200">
          <td className="px-3 py-2 text-center text-indigo-500">
            <Plus size={14} className="mx-auto" />
          </td>
          <td className="px-3 py-2 border-r border-gray-200/80 min-w-[210px]">
            <input
              autoFocus
              type="text"
              value={inlineDraft.title}
              onChange={(e) => setInlineDraft((p) => ({ ...p, title: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void submitInlineCreate();
                }
                if (e.key === 'Escape') setInlineAddGroup(null);
              }}
              placeholder="Type task name..."
              className="w-full px-2 py-1 text-xs font-medium rounded border border-indigo-300 bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <textarea
              rows={2}
              value={inlineDraft.description}
              onChange={(e) => setInlineDraft((p) => ({ ...p, description: e.target.value }))}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void submitInlineCreate();
                }
                if (e.key === 'Escape') setInlineAddGroup(null);
              }}
              placeholder="Task details / key points (optional)..."
              className="w-full mt-1.5 px-2 py-1 text-[11px] leading-snug rounded border border-gray-200 bg-white focus:outline-none focus:ring-1 focus:ring-indigo-400 resize-y"
            />
            <div className="flex items-center gap-1 mt-1">
              <select
                value={inlineDraft.departmentId}
                onChange={(e) => {
                  const dId = e.target.value;
                  const nextDeptName = departments.find((d) => d.id === Number(dId))?.name;
                  const nextCats = getCategoriesForDept(nextDeptName);
                  setInlineDraft((p) => ({
                    ...p,
                    departmentId: dId,
                    category: nextCats[0] || 'Other',
                    assignedToId: '',
                  }));
                }}
                className="text-[11px] px-1.5 py-0.5 rounded border border-gray-200 bg-white text-gray-700"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              {isProjectManager && projects.length > 0 && (
                <select
                  value={inlineDraft.projectId}
                  onChange={(e) => setInlineDraft((p) => ({ ...p, projectId: e.target.value }))}
                  className="text-[11px] px-1.5 py-0.5 rounded border border-gray-200 bg-white text-gray-700"
                >
                  <option value="">Project...</option>
                  {projects.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {inlineError && <p className="text-[11px] text-red-600 mt-1">{inlineError}</p>}
          </td>
          <td className="px-3 py-2 border-r border-gray-200/80">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-xs font-medium bg-amber-50 text-amber-800 border-amber-200">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Pending
            </span>
          </td>
          <td className="px-3 py-2 border-r border-gray-200/80">
            <select
              value={inlineDraft.assignedToId}
              onChange={(e) => setInlineDraft((p) => ({ ...p, assignedToId: e.target.value }))}
              className="w-full px-2 py-1 text-xs rounded border border-gray-200 bg-white"
            >
              <option value="">Select assignee...</option>
              {assignable.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </select>
          </td>
          <td className="px-3 py-2 border-r border-gray-200/80">
            <input
              type="datetime-local"
              value={inlineDraft.deadline}
              onChange={(e) => setInlineDraft((p) => ({ ...p, deadline: e.target.value }))}
              className="px-1.5 py-1 text-[11px] rounded border border-gray-200 bg-white"
            />
          </td>
          <td className="px-3 py-2 border-r border-gray-200/80">
            <select
              value={inlineDraft.priority}
              onChange={(e) => setInlineDraft((p) => ({ ...p, priority: e.target.value }))}
              className="px-2 py-1 text-xs rounded border border-gray-200 bg-white"
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
            </select>
          </td>
          <td className="px-3 py-2 border-r border-gray-200/80">
            <select
              value={inlineDraft.category}
              onChange={(e) => setInlineDraft((p) => ({ ...p, category: e.target.value }))}
              className="max-w-[140px] px-1.5 py-1 text-[11px] rounded border border-gray-200 bg-white"
            >
              {cats.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </td>
          <td className="px-3 py-2 text-right whitespace-nowrap">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={inlineCreating}
                onClick={() => void submitInlineCreate()}
                className="px-2.5 py-1 rounded bg-[#111111] hover:bg-gray-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {inlineCreating ? 'Saving...' : 'Assign'}
              </button>
              <button
                type="button"
                onClick={() => setInlineAddGroup(null)}
                className="p-1 text-gray-400 hover:text-gray-700"
                aria-label="Cancel inline create"
              >
                <X size={14} />
              </button>
            </div>
          </td>
        </tr>
      );
    }

    // Mobile compact inline add form
    return (
      <div key={`inline-mob-${groupKey}`} className="p-3.5 bg-indigo-50/40 border border-indigo-200 rounded-xl space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-indigo-900">Quick Assign Task</span>
          <button type="button" onClick={() => setInlineAddGroup(null)} className="text-gray-400 hover:text-gray-700">
            <X size={15} />
          </button>
        </div>
        {inlineError && <p className="text-xs text-red-600">{inlineError}</p>}
        <input
          autoFocus
          type="text"
          value={inlineDraft.title}
          onChange={(e) => setInlineDraft((p) => ({ ...p, title: e.target.value }))}
          placeholder="Task name *"
          className="w-full px-3 py-2 text-xs rounded-lg border border-indigo-200 bg-white"
        />
        <textarea
          rows={2}
          value={inlineDraft.description}
          onChange={(e) => setInlineDraft((p) => ({ ...p, description: e.target.value }))}
          placeholder="Task details / key points (optional)..."
          className="w-full px-3 py-2 text-xs rounded-lg border border-indigo-200 bg-white resize-y"
        />
        <div className="grid grid-cols-2 gap-2">
          <select
            value={inlineDraft.departmentId}
            onChange={(e) => {
              const dId = e.target.value;
              const nextDeptName = departments.find((d) => d.id === Number(dId))?.name;
              const nextCats = getCategoriesForDept(nextDeptName);
              setInlineDraft((p) => ({
                ...p,
                departmentId: dId,
                category: nextCats[0] || 'Other',
                assignedToId: '',
              }));
            }}
            className="px-2.5 py-2 text-xs rounded-lg border border-gray-200 bg-white"
          >
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={inlineDraft.assignedToId}
            onChange={(e) => setInlineDraft((p) => ({ ...p, assignedToId: e.target.value }))}
            className="px-2.5 py-2 text-xs rounded-lg border border-gray-200 bg-white"
          >
            <option value="">Assignee...</option>
            {assignable.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            value={inlineDraft.category}
            onChange={(e) => setInlineDraft((p) => ({ ...p, category: e.target.value }))}
            className="px-2.5 py-2 text-xs rounded-lg border border-gray-200 bg-white"
          >
            {cats.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={inlineDraft.priority}
            onChange={(e) => setInlineDraft((p) => ({ ...p, priority: e.target.value }))}
            className="px-2.5 py-2 text-xs rounded-lg border border-gray-200 bg-white"
          >
            <option value="Low">Low</option>
            <option value="Medium">Medium</option>
            <option value="High">High</option>
            <option value="Urgent">Urgent</option>
          </select>
        </div>
        <input
          type="datetime-local"
          value={inlineDraft.deadline}
          onChange={(e) => setInlineDraft((p) => ({ ...p, deadline: e.target.value }))}
          className="w-full px-2.5 py-2 text-xs rounded-lg border border-gray-200 bg-white"
        />
        <button
          type="button"
          disabled={inlineCreating}
          onClick={() => void submitInlineCreate()}
          className="w-full py-2 rounded-lg bg-[#111111] text-white text-xs font-semibold"
        >
          {inlineCreating ? 'Assigning...' : 'Assign Task'}
        </button>
      </div>
    );
  };

  const renderNotionTable = (
    rows: any[],
    groupKey: string,
    defaultDeptId?: number,
    defaultProjectId?: number
  ) => {
    const completedCount = rows.filter((r) => r.status === 'Approved').length;
    const isAddingHere = inlineAddGroup === groupKey;

    return (
      <>
        {/* Desktop Notion Grid Table */}
        <div className="hidden md:block overflow-x-auto border border-gray-200 rounded-lg bg-white">
          <table className="w-full text-left border-collapse text-xs sm:text-[13px] min-w-[820px]">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50/70 text-gray-500">
                <th className="w-9 px-3 py-2 text-center border-r border-gray-200/70">
                  <input
                    type="checkbox"
                    checked={rows.length > 0 && rows.every((r) => selectedIds.includes(r.id))}
                    onChange={(e) => {
                      const rowIds = rows.map((r) => r.id);
                      if (e.target.checked) {
                        setSelectedIds((prev) => Array.from(new Set([...prev, ...rowIds])));
                      } else {
                        setSelectedIds((prev) => prev.filter((id) => !rowIds.includes(id)));
                      }
                    }}
                    className="rounded border-gray-300"
                  />
                </th>
                <th className="px-3 py-2 font-medium border-r border-gray-200/70 min-w-[220px]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-gray-400">Aa</span> Task name
                  </span>
                </th>
                <th className="px-3 py-2 font-medium border-r border-gray-200/70 w-[140px]">
                  <span className="inline-flex items-center gap-1.5">◌ Status</span>
                </th>
                <th className="px-3 py-2 font-medium border-r border-gray-200/70 w-[165px]">
                  <span className="inline-flex items-center gap-1.5">
                    <Users size={13} className="text-gray-400" /> Assignee
                  </span>
                </th>
                <th className="px-3 py-2 font-medium border-r border-gray-200/70 w-[165px]">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar size={13} className="text-gray-400" /> Due
                  </span>
                </th>
                <th className="px-3 py-2 font-medium border-r border-gray-200/70 w-[115px]">
                  <span className="inline-flex items-center gap-1.5">
                    <Flame size={13} className="text-gray-400" /> Priority
                  </span>
                </th>
                <th className="px-3 py-2 font-medium border-r border-gray-200/70">
                  <span className="inline-flex items-center gap-1.5">
                    <Tag size={13} className="text-gray-400" /> Tags
                  </span>
                </th>
                <th className="px-3 py-2 font-medium text-right w-[100px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200/70">
              {rows.map((t) => {
                const editable = canEditTaskRecord(t);
                const deletable = canDeleteTaskRecord(t);
                const isOverdue = t.status !== 'Approved' && t.deadline && new Date(t.deadline).getTime() < Date.now();
                const assignableForTask = getAssignableForDept(t.departmentId);

                return (
                  <tr
                    key={t.id}
                    className="hover:bg-slate-50/90 transition-colors group"
                  >
                    <td className="px-3 py-2.5 text-center border-r border-gray-200/60">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(t.id)}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                          )
                        }
                        className="rounded border-gray-300"
                      />
                    </td>

                    {/* Task Name */}
                    <td className="px-3 py-2.5 border-r border-gray-200/60 max-w-[320px]">
                      <button
                        type="button"
                        onClick={() => navigate(`/tasks/${t.id}`)}
                        className="text-left inline-flex items-start gap-2 group/title"
                      >
                        <FileText size={14} className="text-gray-400 mt-0.5 shrink-0" />
                        <span className="font-medium text-gray-900 group-hover/title:text-indigo-600 group-hover/title:underline">
                          {t.title}
                        </span>
                      </button>

                      {editingDescTaskId === t.id ? (
                        <div className="pl-5 mt-1.5 space-y-1">
                          <textarea
                            autoFocus
                            rows={2}
                            value={editingDescValue}
                            onChange={(e) => setEditingDescValue(e.target.value)}
                            onKeyDown={(e) => {
                              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                e.preventDefault();
                                void saveInlineDescription(t);
                              }
                              if (e.key === 'Escape') setEditingDescTaskId(null);
                            }}
                            placeholder="Add task details or key points..."
                            className="w-full px-2 py-1 text-[11px] leading-snug rounded border border-indigo-300 bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                          />
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void saveInlineDescription(t)}
                              className="px-2 py-0.5 text-[11px] font-medium rounded bg-indigo-600 text-white hover:bg-indigo-700"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDescTaskId(null)}
                              className="px-2 py-0.5 text-[11px] rounded text-gray-600 hover:bg-gray-100"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : t.description && t.description.trim() !== t.title.trim() ? (
                        <div className="pl-5 mt-0.5">
                          {editable ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDescTaskId(t.id);
                                setEditingDescValue(t.description || '');
                              }}
                              title="Click to edit task details / key points"
                              className="text-left text-[11px] text-gray-500 hover:text-gray-800 line-clamp-2 whitespace-pre-line"
                            >
                              {t.description}
                            </button>
                          ) : (
                            <p className="text-[11px] text-gray-500 line-clamp-2 whitespace-pre-line">{t.description}</p>
                          )}
                        </div>
                      ) : editable ? (
                        <div className="pl-5 mt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDescTaskId(t.id);
                              setEditingDescValue('');
                            }}
                            className="text-[11px] text-gray-400 hover:text-indigo-600 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            + Add details / key points
                          </button>
                        </div>
                      ) : null}

                      {(t.client?.name || t.clientName) && (
                        <div className="text-[11px] text-gray-400 pl-5 mt-0.5">
                          Client: {t.client?.name || t.clientName}
                        </div>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-3 py-2.5 border-r border-gray-200/60">
                      {renderStatusCell(t)}
                    </td>

                    {/* Assignee */}
                    <td className="px-3 py-2.5 border-r border-gray-200/60">
                      {editable ? (
                        <select
                          value={t.assignedToId || ''}
                          onChange={(e) =>
                            void handleInlineFieldUpdate(t, {
                              assignedToId: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          className="w-full text-xs bg-transparent border-none outline-none focus:ring-0 text-gray-700 cursor-pointer py-0 px-0"
                        >
                          <option value="">Unassigned</option>
                          {assignableForTask.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.name}
                            </option>
                          ))}
                        </select>
                      ) : t.assignedTo ? (
                        <span className="inline-flex items-center gap-1.5 text-gray-800">
                          <span className="w-5 h-5 rounded-full bg-gray-100 border border-gray-200 text-gray-700 inline-flex items-center justify-center text-[10px] font-bold shrink-0">
                            {t.assignedTo.name.charAt(0)}
                          </span>
                          <span className="truncate">{t.assignedTo.name}</span>
                        </span>
                      ) : (
                        <span className="text-gray-400 italic">Unassigned</span>
                      )}
                    </td>

                    {/* Due Date & Time */}
                    <td className="px-3 py-2.5 border-r border-gray-200/60 whitespace-nowrap">
                      {editable && editingDueTaskId === t.id ? (
                        <input
                          autoFocus
                          type="datetime-local"
                          value={editingDueValue}
                          onChange={(e) => setEditingDueValue(e.target.value)}
                          onBlur={() => {
                            if (editingDueValue) {
                              void handleInlineFieldUpdate(t, {
                                deadline: toIsoFromDateTimeInput(editingDueValue),
                              });
                            }
                            setEditingDueTaskId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && editingDueValue) {
                              void handleInlineFieldUpdate(t, {
                                deadline: toIsoFromDateTimeInput(editingDueValue),
                              });
                              setEditingDueTaskId(null);
                            }
                            if (e.key === 'Escape') setEditingDueTaskId(null);
                          }}
                          className="px-1.5 py-0.5 text-[11px] border border-indigo-400 rounded bg-white"
                        />
                      ) : (
                        <span
                          onClick={() => {
                            if (!editable) return;
                            setEditingDueTaskId(t.id);
                            setEditingDueValue(t.deadline ? toDateTimeLocalInput(t.deadline) : defaultDeadlineInput());
                          }}
                          className={`${isOverdue ? 'text-red-600 font-semibold' : 'text-gray-600'} ${
                            editable ? 'cursor-pointer hover:underline decoration-dotted' : ''
                          }`}
                          title={editable ? 'Click to edit due date & time' : undefined}
                        >
                          {formatDateTime(t.deadline)}
                        </span>
                      )}
                    </td>

                    {/* Priority */}
                    <td className="px-3 py-2.5 border-r border-gray-200/60">
                      {editable ? (
                        <select
                          value={t.priority}
                          onChange={(e) => void handleInlineFieldUpdate(t, { priority: e.target.value })}
                          className={`px-2 py-0.5 rounded border text-xs font-medium cursor-pointer outline-none ${
                            PRIORITY_PILL[t.priority] || 'bg-gray-50 text-gray-700 border-gray-200'
                          }`}
                        >
                          <option value="Low" className="bg-white text-gray-900">Low</option>
                          <option value="Medium" className="bg-white text-gray-900">Medium</option>
                          <option value="High" className="bg-white text-gray-900">High</option>
                          <option value="Urgent" className="bg-white text-gray-900">Urgent</option>
                        </select>
                      ) : (
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-xs font-medium ${
                            PRIORITY_PILL[t.priority] || 'bg-gray-50 text-gray-700 border-gray-200'
                          }`}
                        >
                          {t.priority}
                        </span>
                      )}
                    </td>

                    {/* Tags */}
                    <td className="px-3 py-2.5 border-r border-gray-200/60">
                      <div className="flex flex-wrap gap-1">
                        {t.department?.name && (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[11px] font-medium">
                            {t.department.name}
                          </span>
                        )}
                        {t.category && (
                          <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 text-[11px] font-medium">
                            {t.category}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => navigate(`/tasks/${t.id}`)}
                          className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-indigo-600"
                          title="Open Task Details"
                        >
                          <Eye size={14} />
                        </button>
                        {editable && onEditFullTask && (
                          <button
                            type="button"
                            onClick={() => onEditFullTask(t)}
                            className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-900"
                            title="Full Edit"
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                        {deletable && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteSingle(t.id)}
                            className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-600"
                            title="Delete"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {allowCreate && isAddingHere && renderInlineAddRow(groupKey, true)}

              {allowCreate && !isAddingHere && (
                <tr>
                  <td colSpan={8} className="p-0">
                    <button
                      type="button"
                      onClick={() => openInlineAdd(groupKey, defaultDeptId, defaultProjectId)}
                      className="w-full text-left px-3 py-2 text-xs text-gray-400 hover:text-gray-700 hover:bg-gray-50/80 transition flex items-center gap-1.5"
                    >
                      <Plus size={13} /> New task
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {rows.length > 0 && (
            <div className="px-4 py-1.5 bg-gray-50/50 border-t border-gray-100 text-[11px] text-gray-400 flex items-center justify-between">
              <span>
                COMPLETE <strong className="text-gray-600">{completedCount}/{rows.length}</strong>
              </span>
              {onOpenFullCreateModal && allowCreate && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenFullCreateModal({
                      departmentId: defaultDeptId ? String(defaultDeptId) : undefined,
                      projectId: defaultProjectId ? String(defaultProjectId) : undefined,
                    })
                  }
                  className="text-indigo-600 hover:underline font-medium"
                >
                  + Add with full details / attachments
                </button>
              )}
            </div>
          )}
        </div>

        {/* Mobile Notion List (< md) */}
        <div className="md:hidden space-y-2.5">
          {rows.map((t) => {
            const isOverdue = t.status !== 'Approved' && t.deadline && new Date(t.deadline).getTime() < Date.now();
            return (
              <div
                key={`mob-${t.id}`}
                onClick={() => navigate(`/tasks/${t.id}`)}
                className="bg-white border border-gray-200 rounded-xl p-3.5 space-y-2.5 shadow-2xs cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm text-gray-900 leading-snug">{t.title}</p>
                    {t.description && t.description.trim() !== t.title.trim() && (
                      <p className="text-xs text-gray-600 mt-1 line-clamp-2 whitespace-pre-line">{t.description}</p>
                    )}
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      {t.department?.name} · {t.category}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold shrink-0 ${
                      PRIORITY_PILL[t.priority] || 'bg-gray-50 text-gray-700 border-gray-200'
                    }`}
                  >
                    {t.priority}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100">
                  {renderStatusCell(t)}
                  <div className="text-right text-[11px]">
                    <div className="font-medium text-gray-800">{t.assignedTo?.name || 'Unassigned'}</div>
                    <div className={isOverdue ? 'text-red-600 font-semibold' : 'text-gray-500'}>
                      Due: {formatDateTime(t.deadline)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {allowCreate &&
            (isAddingHere ? (
              renderInlineAddRow(groupKey, false)
            ) : (
              <button
                type="button"
                onClick={() => openInlineAdd(groupKey, defaultDeptId, defaultProjectId)}
                className="w-full py-2.5 rounded-xl border border-dashed border-gray-300 bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50 flex items-center justify-center gap-1.5"
              >
                <Plus size={14} /> New task
              </button>
            ))}
        </div>
      </>
    );
  };

  return (
    <div className="space-y-5">
      {/* Clean Notion Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">{title}</h1>
            {realtimeStatusText && (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[11px] font-medium"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    realtimeStatusText.includes('Connected')
                      ? 'bg-emerald-500'
                      : realtimeStatusText.includes('Connecting')
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-gray-400'
                  }`}
                />
                {realtimeStatusText.replace('Task live updates: ', 'Live: ')}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-gray-500 mt-1">
            {subtitle || 'Manage tasks, assignees, deadlines, and progress in one structured view.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {headerActions}
          {allowCreate && (
            <button
              type="button"
              onClick={() =>
                onOpenFullCreateModal
                  ? onOpenFullCreateModal()
                  : openInlineAdd(viewMode === 'grouped' ? groupedSections[0]?.key || 'all' : 'all')
              }
              className="h-9 sm:h-10 px-4 rounded-lg bg-[#111111] hover:bg-gray-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-xs whitespace-nowrap"
            >
              <Plus size={16} /> New Task
            </button>
          )}
        </div>
      </div>

      {/* Notion View Tabs (Clean full-width underlined tab strip) */}
      <div className="border-b border-gray-200 flex items-center gap-1 sm:gap-2 overflow-x-auto">
        {([
          ['grouped', 'By Project / Dept', Layers],
          ['board', 'Board', Columns3],
          ['all', 'All Tasks', Table2],
          ['load', 'Load per Person', Users],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setViewMode(key)}
            className={`px-3 py-2.5 text-xs sm:text-sm inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 -mb-px transition ${
              viewMode === key
                ? 'border-gray-900 text-gray-900 font-semibold'
                : 'border-transparent text-gray-500 hover:text-gray-800 font-medium'
            }`}
          >
            <Icon size={14} className="shrink-0" /> {label}
          </button>
        ))}
      </div>

      {/* Aligned Filter & Search Strip (Own dedicated clean row — zero edge clipping) */}
      <div className="bg-white border border-gray-200/90 rounded-xl p-2.5 sm:p-3 flex flex-col sm:flex-row sm:items-center gap-2 shadow-2xs">
        <div className="relative flex-1 min-w-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks, assignees, tags, or clients..."
            className="w-full h-9 pl-8 pr-3 text-xs sm:text-sm border border-gray-200 rounded-lg bg-gray-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-gray-200"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-2.5 text-xs sm:text-sm border border-gray-200 rounded-lg bg-white text-gray-700 sm:w-36"
          >
            <option value="">All Status</option>
            {STATUS_COLUMNS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="h-9 px-2.5 text-xs sm:text-sm border border-gray-200 rounded-lg bg-white text-gray-700 sm:w-40"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        {(selectedIds.length > 0 && allowBulkDelete) || assigneeFilter || overdueOnly || statusFilter || deptFilter || search ? (
          <div className="flex items-center gap-2 shrink-0">
            {selectedIds.length > 0 && allowBulkDelete && (
              <button
                type="button"
                onClick={() => void handleBulkDelete()}
                className="h-9 px-3 rounded-lg bg-red-50 text-red-600 border border-red-200 text-xs font-semibold inline-flex items-center gap-1"
              >
                <Trash2 size={13} /> Delete ({selectedIds.length})
              </button>
            )}
            {(assigneeFilter || overdueOnly || statusFilter || deptFilter || search) && (
              <button
                type="button"
                onClick={() => {
                  setAssigneeFilter('');
                  setOverdueOnly(false);
                  setStatusFilter('');
                  setDeptFilter('');
                  setSearch('');
                }}
                className="h-9 px-2.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-600 hover:bg-gray-50"
              >
                Reset
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* Main View Content */}
      {loading ? (
        <div className="py-12 text-center text-sm text-gray-500">Loading tasks workspace...</div>
      ) : viewMode === 'grouped' ? (
        <div className="space-y-6">
          {groupedSections.length === 0 ? (
            <div className="p-8 text-center text-sm text-gray-500 bg-white rounded-xl border border-gray-200">
              No tasks match the current filters.
            </div>
          ) : (
            groupedSections.map((group) => {
              const isCollapsed = Boolean(collapsedGroups[group.key]);
              return (
                <Fragment key={group.key}>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedGroups((p) => ({ ...p, [group.key]: !p[group.key] }))
                        }
                        className="inline-flex items-center gap-1.5 text-sm font-bold text-gray-800 hover:text-black"
                      >
                        {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                        <span>{group.label}</span>
                        <span className="text-xs font-semibold text-gray-400 ml-1">
                          {group.tasks.length}
                        </span>
                      </button>
                    </div>

                    {!isCollapsed &&
                      renderNotionTable(
                        group.tasks,
                        group.key,
                        group.departmentId,
                        group.projectId
                      )}
                  </div>
                </Fragment>
              );
            })
          )}
        </div>
      ) : viewMode === 'all' ? (
        renderNotionTable(filteredTasks, 'all')
      ) : viewMode === 'board' ? (
        <div className="flex gap-4 overflow-x-auto pb-3">
          {STATUS_COLUMNS.map((colStatus) => {
            const colTasks = filteredTasks.filter((t) => t.status === colStatus);
            const meta = STATUS_META[colStatus] || { dot: 'bg-gray-400', pill: 'bg-gray-100 text-gray-700' };
            return (
              <div
                key={colStatus}
                className="w-72 shrink-0 bg-gray-50/90 border border-gray-200 rounded-xl p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between px-1">
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${meta.pill}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                    {colStatus}
                  </span>
                  <span className="text-xs font-semibold text-gray-400">{colTasks.length}</span>
                </div>

                <div className="space-y-2">
                  {colTasks.length === 0 ? (
                    <p className="text-[11px] text-gray-400 text-center py-4">Empty</p>
                  ) : (
                    colTasks.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => navigate(`/tasks/${t.id}`)}
                        className="bg-white border border-gray-200 rounded-lg p-3 space-y-2 shadow-2xs hover:shadow-sm cursor-pointer transition"
                      >
                        <p className="font-semibold text-xs sm:text-sm text-gray-900 leading-snug">
                          {t.title}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {t.department?.name && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-medium">
                              {t.department.name}
                            </span>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                              PRIORITY_PILL[t.priority] || 'bg-gray-50 text-gray-700'
                            }`}
                          >
                            {t.priority}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1 border-t border-gray-100">
                          <span className="truncate max-w-[120px]">
                            {t.assignedTo?.name || 'Unassigned'}
                          </span>
                          <span>{formatDateTime(t.deadline)}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Load per person view */
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          {loadPerPerson.length === 0 ? (
            <div className="p-8 text-center text-sm text-gray-500">No tasks found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm min-w-[520px]">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Person</th>
                    <th className="px-4 py-3 font-medium">Total Tasks</th>
                    <th className="px-4 py-3 font-medium">Active / Open</th>
                    <th className="px-4 py-3 font-medium">Overdue</th>
                    <th className="px-4 py-3 font-medium">Approved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loadPerPerson.map((person) => (
                    <tr
                      key={person.id}
                      onClick={() => {
                        setAssigneeFilter(person.id);
                        setViewMode('all');
                      }}
                      className="hover:bg-gray-50 cursor-pointer"
                    >
                      <td className="px-4 py-3 font-semibold text-gray-900 flex items-center gap-2">
                        <UserCheck size={14} className="text-indigo-500" />
                        <span>{person.name}</span>
                        <span className="text-[11px] font-normal text-gray-400">({person.role})</span>
                      </td>
                      <td className="px-4 py-3 text-gray-700">{person.total}</td>
                      <td className="px-4 py-3 text-blue-700 font-semibold">{person.active}</td>
                      <td className="px-4 py-3 text-red-600 font-semibold">{person.overdue}</td>
                      <td className="px-4 py-3 text-emerald-700 font-semibold">{person.approved}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
