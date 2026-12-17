import { useEffect, useState, type FormEvent } from 'react';
import { portalService } from '../services/portalService';
import { openInvoicePrintWindow, type InvoiceData } from '../utils/invoiceTemplate';
import { formatDateTime } from '../utils/dateTime';
import {
  Briefcase,
  CheckCircle2,
  XCircle,
  FileText,
  Calendar,
  CreditCard,
  MessageSquarePlus,
  Printer,
  FolderKanban,
  Clock,
  AlertCircle
} from 'lucide-react';

type TabKey = 'overview' | 'deliverables' | 'content' | 'invoices' | 'reports' | 'requests';

export default function ClientPortal() {
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<InvoiceData[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [calendars, setCalendars] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [requestForm, setRequestForm] = useState({ clientId: '', title: '', description: '' });
  const [taskStatusFilter, setTaskStatusFilter] = useState<'all' | 'open' | 'done'>('all');
  const [contentFeedback, setContentFeedback] = useState<Record<number, string>>({});
  const [expandedReportId, setExpandedReportId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadPortal = async () => {
    try {
      setLoading(true);
      setError('');
      const [overviewData, taskData, invoiceData, reportData, requestData, calendarData] = await Promise.all([
        portalService.getOverview(),
        portalService.getTasks(),
        portalService.getInvoices(),
        portalService.getReports(),
        portalService.getRequests(),
        portalService.getContentCalendars().catch(() => [])
      ]);
      setOverview(overviewData);
      setTasks(Array.isArray(taskData) ? taskData : []);
      setInvoices(Array.isArray(invoiceData) ? invoiceData : []);
      setReports(Array.isArray(reportData) ? reportData : []);
      setRequests(Array.isArray(requestData) ? requestData : []);
      setCalendars(Array.isArray(calendarData) ? calendarData : []);
      if (overviewData?.clients?.length === 1) {
        setRequestForm(prev => (prev.clientId ? prev : { ...prev, clientId: String(overviewData.clients[0].id) }));
      }
    } catch {
      setError('This account has no active client workspace membership.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPortal();
  }, []);

  const handleTaskApproval = async (taskId: number, status: 'Approved' | 'Rejected') => {
    setNotice('');
    try {
      await portalService.approveTask(taskId, status);
      setTasks(await portalService.getTasks());
      setNotice(`Deliverable marked as ${status}.`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to update deliverable approval.');
    }
  };

  const handleContentDecision = async (itemId: number, status: 'Approved' | 'Rejected') => {
    setNotice('');
    try {
      await portalService.decideContentItem(itemId, status, contentFeedback[itemId]);
      setCalendars(await portalService.getContentCalendars());
      setNotice(`Content item marked as ${status}.`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to update content item.');
    }
  };

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!requestForm.clientId || !requestForm.title.trim()) return;
    setNotice('');
    try {
      await portalService.createRequest({
        clientId: Number(requestForm.clientId),
        title: requestForm.title.trim(),
        description: requestForm.description.trim() || requestForm.title.trim()
      });
      setRequestForm(prev => ({ ...prev, title: '', description: '' }));
      setRequests(await portalService.getRequests());
      setNotice('Your request has been submitted to the BizLeap team.');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to submit request.');
    }
  };

  const clients = overview?.clients || [];
  const totalProjects = clients.reduce((sum: number, c: any) => sum + (c.projects?.length || 0), 0);
  const pendingTaskApprovals = tasks.filter(t => t.clientApprovalStatus !== 'Approved').length;
  const pendingContentApprovals = calendars.reduce(
    (sum: number, cal: any) => sum + (cal.items?.filter((i: any) => i.status === 'Draft').length || 0),
    0
  );
  const totalOutstanding = invoices.reduce(
    (sum, inv) => sum + Math.max(0, Number(inv.totalAmount || 0) - Number(inv.amountPaid || 0)),
    0
  );

  const tabs: Array<{ key: TabKey; label: string; count?: number }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'deliverables', label: 'Brand Tasks', count: tasks.length },
    { key: 'content', label: 'Content Approvals', count: pendingContentApprovals },
    { key: 'invoices', label: 'Invoices', count: invoices.length },
    { key: 'reports', label: 'Reports', count: reports.length },
    { key: 'requests', label: 'Requests', count: requests.length }
  ];

  const completedBrandTasks = tasks.filter(t => ['Approved', 'Completed'].includes(t.status)).length;
  const openBrandTasks = tasks.length - completedBrandTasks;
  const overallProgressPct = tasks.length ? Math.round((completedBrandTasks / tasks.length) * 100) : 0;
  const filteredPortalTasks = tasks.filter(t => {
    const isDone = ['Approved', 'Completed'].includes(t.status);
    if (taskStatusFilter === 'open') return !isDone;
    if (taskStatusFilter === 'done') return isDone;
    return true;
  });

  if (loading) {
    return <div className="p-10 text-center text-gray-500">Loading your Client Portal...</div>;
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="bg-gradient-to-r from-gray-900 to-gray-800 text-white rounded-2xl p-4 sm:p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-gray-300 font-semibold">Client Workspace</p>
          <h1 className="text-xl sm:text-2xl font-bold mt-1">
            {clients.length === 1 ? `${clients[0].name} Portal` : 'Client Portal'}
          </h1>
          <p className="text-xs sm:text-sm text-gray-300 mt-1">
            Track project milestones, review deliverables & content calendars, download GST invoices, and submit requests.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className="w-full sm:w-auto justify-center inline-flex items-center gap-2 bg-white text-gray-900 px-4 py-2 rounded-lg text-sm font-semibold hover:bg-gray-100 transition"
        >
          <MessageSquarePlus size={16} /> New Request
        </button>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 p-4 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 text-green-800 rounded-xl text-sm">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-gray-100 rounded-xl p-3.5 sm:p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 text-gray-500 text-xs font-medium">
            <span className="truncate">Brand Progress</span>
            <FolderKanban size={16} className="text-indigo-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-gray-900 mt-2">
            {tasks.length ? `${completedBrandTasks}/${tasks.length} (${overallProgressPct}%)` : `${totalProjects} Projects`}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">{openBrandTasks} open task(s)</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-xl p-3.5 sm:p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 text-gray-500 text-xs font-medium">
            <span className="truncate">Pending Approvals</span>
            <Clock size={16} className="text-amber-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-gray-900 mt-2">{pendingTaskApprovals + pendingContentApprovals}</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-xl p-3.5 sm:p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 text-gray-500 text-xs font-medium">
            <span className="truncate">Published Reports</span>
            <FileText size={16} className="text-emerald-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-gray-900 mt-2">{reports.length}</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-xl p-3.5 sm:p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 text-gray-500 text-xs font-medium">
            <span className="truncate">Balance Due</span>
            <CreditCard size={16} className="text-rose-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-bold text-gray-900 mt-2 truncate">₹{totalOutstanding.toLocaleString('en-IN')}</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex overflow-x-auto sm:flex-wrap gap-2 border-b border-gray-200 pb-2">
        {tabs.map(tab => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition flex items-center gap-2 whitespace-nowrap shrink-0 ${
              activeTab === tab.key
                ? 'bg-gray-900 text-white'
                : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`text-xs px-1.5 py-0.5 rounded-full ${
                  activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-700'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm space-y-4">
            <h2 className="font-bold text-gray-900 flex items-center gap-2">
              <Briefcase size={18} className="text-indigo-600" /> Brand Progress &amp; Assigned Team
            </h2>
            {clients.length === 0 ? (
              <p className="text-sm text-gray-500">No active accounts linked.</p>
            ) : (
              clients.map((client: any) => {
                const stats = client.taskStats || {
                  totalTasks: client.tasks?.length || 0,
                  completedCount: (client.tasks || []).filter((t: any) => ['Approved', 'Completed'].includes(t.status)).length,
                  openCount: (client.tasks || []).filter((t: any) => !['Approved', 'Completed'].includes(t.status)).length,
                  overdueCount: 0,
                  completionPct: 0,
                };
                return (
                  <div key={client.id} className="border rounded-xl p-4 space-y-3">
                    <div className="flex justify-between items-center gap-2">
                      <div>
                        <h3 className="font-bold text-gray-900">{client.companyName || client.name}</h3>
                        {client.accountManager?.name && (
                          <p className="text-xs text-gray-500">Account Owner: {client.accountManager.name}</p>
                        )}
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                        {client.healthStatus || client.status || 'Active'}
                      </span>
                    </div>

                    {/* Overall Brand Task Progress */}
                    <div className="bg-gray-50 p-3 rounded-lg space-y-1.5">
                      <div className="flex justify-between text-xs font-medium">
                        <span className="text-gray-700">Overall Brand Tasks</span>
                        <span className="text-gray-900">
                          {stats.totalTasks ? `${stats.completedCount}/${stats.totalTasks} (${stats.completionPct}%)` : 'No tasks yet'}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                        <div className="h-full bg-gray-900 rounded-full" style={{ width: `${stats.completionPct}%` }} />
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-gray-500 pt-0.5">
                        <span>Open: <strong className="text-gray-800">{stats.openCount}</strong></span>
                        <span>Overdue: <strong className={stats.overdueCount > 0 ? 'text-red-600' : 'text-gray-800'}>{stats.overdueCount}</strong></span>
                      </div>
                    </div>

                    {/* Team working on THIS client's brand only */}
                    {Array.isArray(client.assignedTeam) && client.assignedTeam.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-xs font-semibold text-gray-600">Team Handling Your Brand</p>
                        <div className="flex flex-wrap gap-1.5">
                          {client.assignedTeam.map((m: any) => (
                            <span key={m.id} className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 text-[11px] font-medium">
                              {m.name} ({m.openCount} open · {m.completedCount} done)
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {client.projects?.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <p className="text-xs font-semibold text-gray-600">Projects</p>
                        {client.projects.map((proj: any) => {
                          const projTasks = tasks.filter(t => t.projectId === proj.id);
                          const done = projTasks.filter(t => ['Approved', 'Completed'].includes(t.status)).length;
                          const pct = projTasks.length ? Math.round((done / projTasks.length) * 100) : 0;
                          return (
                            <div key={proj.id} className="bg-gray-50 p-3 rounded-lg">
                              <div className="flex justify-between text-xs font-medium mb-1">
                                <span>{proj.name}</span>
                                <span>{projTasks.length ? `${done}/${projTasks.length} (${pct}%)` : proj.status}</span>
                              </div>
                              <div className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                                <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="space-y-6">
            {/* Live Brand Activity */}
            <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-gray-900 flex items-center gap-2">
                  <Clock size={18} className="text-indigo-600" /> Active Brand Tasks
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('deliverables')}
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  View all ({tasks.length}) →
                </button>
              </div>
              {tasks.length === 0 ? (
                <p className="text-sm text-gray-500">No tasks assigned for your brand yet.</p>
              ) : (
                <div className="divide-y divide-gray-100">
                  {tasks.slice(0, 6).map((t: any) => (
                    <div key={t.id} className="py-2.5 flex items-start justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900 truncate">{t.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Assignee: <strong className="text-gray-700">{t.assignedTo?.name || 'Team Member'}</strong>
                          {t.assignedTo?.designation ? ` (${t.assignedTo.designation})` : ''} · Due: {formatDateTime(t.deadline)}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-700 shrink-0">
                        {t.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm space-y-4">
              <h2 className="font-bold text-gray-900 flex items-center gap-2">
                <Calendar size={18} className="text-indigo-600" /> Meetings
              </h2>
              {clients.flatMap((c: any) => c.meetings || []).length === 0 ? (
                <p className="text-sm text-gray-500">No meetings scheduled.</p>
              ) : (
                <div className="divide-y">
                  {clients.flatMap((c: any) => c.meetings || []).map((m: any) => (
                    <div key={m.id} className="py-3 flex flex-wrap justify-between items-center gap-2 text-sm">
                      <div>
                        <span className="font-medium text-gray-900 block">{m.title}</span>
                        <span className="text-xs text-gray-500">
                          {new Date(m.startAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </span>
                      </div>
                      {m.locationLink && /^https?:\/\//i.test(m.locationLink) && (
                        <a
                          href={m.locationLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-indigo-600 hover:underline"
                        >
                          Join link →
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: DELIVERABLES / BRAND TASKS */}
      {activeTab === 'deliverables' && (
        <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-gray-900">Your Brand Tasks &amp; Deliverables</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Live progress of all tasks assigned to employees specifically for your brand.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-gray-200 p-0.5 text-xs bg-gray-50">
              {([
                ['all', `All (${tasks.length})`],
                ['open', `In Progress (${openBrandTasks})`],
                ['done', `Completed (${completedBrandTasks})`],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTaskStatusFilter(key)}
                  className={`px-2.5 py-1 rounded-md font-medium transition ${
                    taskStatusFilter === key ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {filteredPortalTasks.length === 0 ? (
            <p className="text-sm text-gray-500 py-4">No brand tasks in this view yet.</p>
          ) : (
            <div className="divide-y">
              {filteredPortalTasks.map(task => (
                <div key={task.id} className="py-4 flex flex-wrap justify-between items-center gap-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-gray-900">{task.title}</p>
                      <span className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700">{task.status}</span>
                      {task.priority && (
                        <span className="px-2 py-0.5 rounded-full text-xs bg-indigo-50 text-indigo-700">{task.priority}</span>
                      )}
                    </div>
                    {task.description && task.description.trim() !== task.title.trim() && (
                      <p className="text-xs text-gray-600 line-clamp-2">{task.description}</p>
                    )}
                    <p className="text-xs text-gray-500">
                      Assigned to: <strong className="text-gray-700">{task.assignedTo?.name || 'Team Member'}</strong>
                      {task.assignedTo?.designation ? ` (${task.assignedTo.designation})` : ''}
                      {' · '}Project: {task.project?.name || 'Brand-wide'}
                      {' · '}Due: {formatDateTime(task.deadline)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                        task.clientApprovalStatus === 'Approved'
                          ? 'bg-green-100 text-green-700'
                          : task.clientApprovalStatus === 'Rejected'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {task.clientApprovalStatus === 'NotRequested' ? 'Pending Review' : task.clientApprovalStatus}
                    </span>
                    {task.clientApprovalStatus !== 'Approved' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleTaskApproval(task.id, 'Approved')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs font-medium hover:bg-green-700"
                        >
                          <CheckCircle2 size={14} /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTaskApproval(task.id, 'Rejected')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-medium hover:bg-red-50"
                        >
                          <XCircle size={14} /> Request Changes
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: CONTENT CALENDAR APPROVALS */}
      {activeTab === 'content' && (
        <div className="space-y-4">
          {calendars.length === 0 ? (
            <div className="bg-white border border-gray-100 rounded-xl p-8 text-center text-gray-500 text-sm">
              No content calendars published for your account yet.
            </div>
          ) : (
            calendars.map(cal => (
              <div key={cal.id} className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-2 border-b pb-3">
                  <div>
                    <h2 className="font-bold text-gray-900">{cal.title}</h2>
                    <p className="text-xs text-gray-500">Month {cal.month}/{cal.year} · Status: {cal.status}</p>
                  </div>
                </div>
                {cal.items?.length ? (
                  <div className="grid md:grid-cols-2 gap-4">
                    {cal.items.map((item: any) => (
                      <div key={item.id} className="border rounded-xl p-4 space-y-2 bg-gray-50/50">
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <span className="text-xs font-semibold text-indigo-600">{item.platform} · {item.postType}</span>
                            <h3 className="font-bold text-sm text-gray-900">{item.topic}</h3>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                              item.status === 'Approved' || item.status === 'ConvertedToTask'
                                ? 'bg-green-100 text-green-700'
                                : item.status === 'Rejected'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500">Scheduled: {new Date(item.scheduledDate).toLocaleDateString('en-IN')}</p>
                        <p className="text-xs text-gray-700 whitespace-pre-line">{item.content}</p>
                        {item.hashtags && <p className="text-xs text-indigo-600">{item.hashtags}</p>}
                        {item.status !== 'Approved' && item.status !== 'ConvertedToTask' && (
                          <div className="pt-2 space-y-2 border-t">
                            <input
                              type="text"
                              placeholder="Optional feedback note..."
                              className="w-full border rounded-lg px-2.5 py-1.5 text-xs bg-white"
                              value={contentFeedback[item.id] ?? item.reviewNotes ?? ''}
                              onChange={e => setContentFeedback({ ...contentFeedback, [item.id]: e.target.value })}
                            />
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => handleContentDecision(item.id, 'Approved')}
                                className="flex-1 bg-green-600 text-white py-1.5 rounded-lg text-xs font-medium hover:bg-green-700"
                              >
                                Approve Post
                              </button>
                              <button
                                type="button"
                                onClick={() => handleContentDecision(item.id, 'Rejected')}
                                className="flex-1 border border-red-200 text-red-600 py-1.5 rounded-lg text-xs font-medium hover:bg-red-50"
                              >
                                Request Revision
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">No scheduled posts in this calendar yet.</p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: INVOICES */}
      {activeTab === 'invoices' && (
        <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm overflow-x-auto">
          <h2 className="font-bold text-gray-900 mb-3">GST Invoices</h2>
          {invoices.length === 0 ? (
            <p className="text-sm text-gray-500">No published invoices.</p>
          ) : (
            <table className="w-full text-sm min-w-[580px]">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="p-3 text-left">Invoice #</th>
                  <th className="p-3 text-left">Due Date</th>
                  <th className="p-3 text-left">Total</th>
                  <th className="p-3 text-left">Paid</th>
                  <th className="p-3 text-left">Status</th>
                  <th className="p-3 text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {invoices.map(invoice => (
                  <tr key={invoice.id}>
                    <td className="p-3 font-medium">{invoice.invoiceNumber}</td>
                    <td className="p-3 text-gray-500">{new Date(invoice.dueDate).toLocaleDateString('en-IN')}</td>
                    <td className="p-3">₹{Number(invoice.totalAmount).toLocaleString('en-IN')}</td>
                    <td className="p-3">₹{Number(invoice.amountPaid).toLocaleString('en-IN')}</td>
                    <td className="p-3">{invoice.status}</td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => openInvoicePrintWindow(invoice)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gray-900 text-white rounded-lg text-xs font-medium hover:bg-gray-800"
                      >
                        <Printer size={13} /> Print / PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB: REPORTS */}
      {activeTab === 'reports' && (
        <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm space-y-3">
          <h2 className="font-bold text-gray-900">Published Reports</h2>
          {reports.length === 0 ? (
            <p className="text-sm text-gray-500">No published reports yet.</p>
          ) : (
            reports.map(report => (
              <div key={report.id} className="border rounded-xl p-4">
                <div className="flex justify-between items-center gap-3">
                  <div>
                    <h3 className="font-semibold text-gray-900">{report.title}</h3>
                    <p className="text-xs text-gray-500">Period: {report.reportingMonth}/{report.reportingYear}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedReportId(expandedReportId === report.id ? null : report.id)}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    {expandedReportId === report.id ? 'Hide Details' : 'View Details'}
                  </button>
                </div>
                {expandedReportId === report.id && report.content && (
                  <pre className="mt-3 p-3 bg-gray-50 rounded-lg text-xs text-gray-700 overflow-x-auto whitespace-pre-wrap">
                    {typeof report.content === 'string' ? report.content : JSON.stringify(report.content, null, 2)}
                  </pre>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: REQUESTS */}
      {activeTab === 'requests' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handleSubmitRequest} className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm space-y-3">
            <h2 className="font-bold text-gray-900">Submit a New Request</h2>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Account *</label>
              <select
                required
                className="w-full border border-gray-300 p-2 rounded-lg text-sm bg-white"
                value={requestForm.clientId}
                onChange={e => setRequestForm({ ...requestForm, clientId: e.target.value })}
              >
                <option value="">Select account...</option>
                {clients.map((client: any) => (
                  <option key={client.id} value={client.id}>{client.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Request Title *</label>
              <input
                required
                className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                placeholder="e.g. Launch Diwali Campaign Creatives"
                value={requestForm.title}
                onChange={e => setRequestForm({ ...requestForm, title: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Details</label>
              <textarea
                rows={4}
                className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                placeholder="Describe goals, links, or deadlines..."
                value={requestForm.description}
                onChange={e => setRequestForm({ ...requestForm, description: e.target.value })}
              />
            </div>
            <button
              type="submit"
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg px-4 py-2.5 text-sm font-medium"
            >
              Submit Request
            </button>
          </form>

          <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm space-y-3">
            <h2 className="font-bold text-gray-900">Request History</h2>
            {requests.length === 0 ? (
              <p className="text-sm text-gray-500">No requests submitted yet.</p>
            ) : (
              <div className="divide-y">
                {requests.map(request => (
                  <div key={request.id} className="py-3 space-y-1 text-sm">
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-gray-900">{request.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700">{request.status}</span>
                    </div>
                    <p className="text-xs text-gray-500">{request.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
