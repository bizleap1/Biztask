import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  MessageCircle,
  Mail,
  ExternalLink,
  RefreshCw,
  AlertTriangle,
  Clock,
  X,
  Copy,
  Check,
  Play,
  Users,
  Send,
} from 'lucide-react';
import api from '../services/api';
import { formatDateTime } from '../utils/dateTime';

type ReminderCategory =
  | 'overdue_task'
  | 'upcoming_task'
  | 'missing_daily_report'
  | 'pending_review'
  | 'report_correction';

type ReminderSeverity = 'high' | 'medium' | 'low';

interface TargetUser {
  id: number;
  name: string;
  username?: string | null;
  email: string | null;
  phone: string | null;
  whatsappNumber: string | null;
  role?: string;
  designation?: string | null;
}

interface UnifiedReminder {
  id: string;
  category: ReminderCategory;
  severity: ReminderSeverity;
  title: string;
  description: string;
  dueAt: string | null;
  targetUser: TargetUser | null;
  actionUrl: string;
}

interface ReminderTemplate {
  key: ReminderCategory;
  label: string;
  emailSubject: string;
  emailBody: string;
  whatsappText: string;
}

interface ReminderSummary {
  total: number;
  high: number;
  medium: number;
  low: number;
}

const CATEGORY_LABELS: Record<ReminderCategory, string> = {
  overdue_task: 'Overdue Task',
  upcoming_task: 'Upcoming Deadline',
  missing_daily_report: 'Missing Daily Report',
  pending_review: 'Pending Review',
  report_correction: 'Report Correction',
};

const isAdminRole = (role?: string) => ['SuperAdmin', 'Admin', 'OperationsManager'].includes(role || '');

const renderTemplate = (
  tpl: string,
  vars: Record<string, string>
): string => {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => vars[k] ?? '');
};

export default function Reminders() {
  const [reminders, setReminders] = useState<UnifiedReminder[]>([]);
  const [summary, setSummary] = useState<ReminderSummary>({
    total: 0,
    high: 0,
    medium: 0,
    low: 0,
  });
  const [templates, setTemplates] = useState<ReminderTemplate[]>([]);
  const [contacts, setContacts] = useState<TargetUser[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Scheduler state (SuperAdmin only)
  const userStr = sessionStorage.getItem('user');
  const currentUser = JSON.parse(userStr || '{}') as { role?: string };
  const isSuperAdmin = currentUser.role === 'SuperAdmin';
  const canDraftToDirectory = ['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead'].includes(currentUser.role || '');
  const [schedulerRunning, setSchedulerRunning] = useState(false);
  const [schedulerResult, setSchedulerResult] = useState<string | null>(null);

  // Modal state for WhatsApp or Email draft
  const [activeChannel, setActiveChannel] = useState<'whatsapp' | 'email' | null>(null);
  const [selectedReminder, setSelectedReminder] = useState<UnifiedReminder | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<number | ''>('');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [subjectInput, setSubjectInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [modalError, setModalError] = useState('');

  const runSchedulerNow = async () => {
    setSchedulerRunning(true);
    setSchedulerResult(null);
    try {
      const { data } = await api.post<{ results: Array<{ job: string; processed: number; skipped: number; errors: number }> }>('/scheduler/run');
      const summary = data.results.map(r => `${r.job}: ${r.processed} sent, ${r.skipped} skipped`).join(' | ');
      setSchedulerResult(`✓ Jobs ran: ${summary}`);
      void fetchReminders();
    } catch {
      setSchedulerResult('✗ Scheduler error — check server logs');
    } finally {
      setSchedulerRunning(false);
    }
  };

  const fetchReminders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params: Record<string, string> = {};
      if (categoryFilter) params.category = categoryFilter;
      if (severityFilter) params.severity = severityFilter;

      const [remindersRes, templatesRes, contactsRes] = await Promise.all([
        api.get<{ reminders: UnifiedReminder[]; summary: ReminderSummary }>('/reminders', {
          params,
        }),
        api.get<{ templates: ReminderTemplate[] }>('/reminders/templates'),
        api.get<{ contacts: TargetUser[] }>('/reminders/contacts').catch(() => ({ data: { contacts: [] } })),
      ]);

      setReminders(remindersRes.data.reminders);
      setSummary(remindersRes.data.summary);
      setTemplates(templatesRes.data.templates);
      setContacts(contactsRes.data.contacts || []);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      setError(apiErr.response?.data?.message || 'Failed to load reminders');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, severityFilter]);

  useEffect(() => {
    void fetchReminders();
  }, [fetchReminders]);

  const openChannelModal = (reminder: UnifiedReminder, channel: 'whatsapp' | 'email') => {
    const tpl = templates.find((t) => t.key === reminder.category);
    const vars: Record<string, string> = {
      name: reminder.targetUser?.name ?? 'Team Member',
      taskTitle: reminder.title,
      dueDate: reminder.dueAt ? formatDateTime(reminder.dueAt) : 'soon',
    };

    setSelectedReminder(reminder);
    setSelectedContactId(reminder.targetUser?.id ?? '');
    setActiveChannel(channel);
    setModalError('');
    setCopied(false);

    if (channel === 'whatsapp') {
      setPhoneInput(
        reminder.targetUser?.whatsappNumber || reminder.targetUser?.phone || ''
      );
      setMessageInput(
        tpl ? renderTemplate(tpl.whatsappText, vars) : reminder.description
      );
    } else {
      setEmailInput(reminder.targetUser?.email || '');
      setSubjectInput(
        tpl ? renderTemplate(tpl.emailSubject, vars) : `Reminder: ${reminder.title}`
      );
      setMessageInput(
        tpl ? renderTemplate(tpl.emailBody, vars) : reminder.description
      );
    }
  };

  const openDirectDraftModal = (channel: 'whatsapp' | 'email', contact?: TargetUser) => {
    setSelectedReminder(null);
    setActiveChannel(channel);
    setModalError('');
    setCopied(false);

    if (contact) {
      setSelectedContactId(contact.id);
      setPhoneInput(contact.whatsappNumber || contact.phone || '');
      setEmailInput(contact.email || '');
      setSubjectInput(`Update / Check-in — BizLeap`);
      setMessageInput(`Hi ${contact.name}, `);
    } else {
      setSelectedContactId('');
      setPhoneInput('');
      setEmailInput('');
      setSubjectInput(`Update / Check-in — BizLeap`);
      setMessageInput('Hi, ');
    }
  };

  const handleSelectRecipient = (idStr: string) => {
    if (!idStr) {
      setSelectedContactId('');
      return;
    }
    const id = Number(idStr);
    const contact = contacts.find((c) => c.id === id);
    setSelectedContactId(id);
    if (contact) {
      setPhoneInput(contact.whatsappNumber || contact.phone || '');
      setEmailInput(contact.email || '');
      if (!selectedReminder && (!messageInput.trim() || messageInput.startsWith('Hi '))) {
        setMessageInput(`Hi ${contact.name}, `);
      }
    }
  };

  const closeModal = () => {
    setActiveChannel(null);
    setSelectedReminder(null);
    setSelectedContactId('');
    setModalError('');
  };

  const handleLaunchWhatsApp = async () => {
    if (!phoneInput.trim() && !selectedContactId) {
      setModalError('Please select an employee or enter a WhatsApp phone number.');
      return;
    }
    setSending(true);
    setModalError('');
    try {
      const { data } = await api.post<{ url: string }>('/reminders/whatsapp-link', {
        phone: phoneInput.trim() || undefined,
        targetUserId: selectedContactId || undefined,
        templateKey: selectedReminder?.category,
        customMessage: messageInput,
      });
      window.open(data.url, '_blank', 'noopener,noreferrer');
      closeModal();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      setModalError(apiErr.response?.data?.message || 'Failed to generate WhatsApp link');
    } finally {
      setSending(false);
    }
  };

  const handleLaunchEmail = async (mode: 'gmail' | 'mailto') => {
    if ((!emailInput.trim() || !emailInput.includes('@')) && !selectedContactId) {
      setModalError('Please select an employee or enter a valid recipient email address.');
      return;
    }
    setSending(true);
    setModalError('');
    try {
      const { data } = await api.post<{
        gmailComposeUrl: string;
        mailtoUrl: string;
      }>('/reminders/email-draft', {
        to: emailInput.trim() || undefined,
        targetUserId: selectedContactId || undefined,
        templateKey: selectedReminder?.category,
        subject: subjectInput,
        body: messageInput,
      });
      const targetUrl = mode === 'gmail' ? data.gmailComposeUrl : data.mailtoUrl;
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      closeModal();
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { message?: string } } };
      setModalError(apiErr.response?.data?.message || 'Failed to generate email draft');
    } finally {
      setSending(false);
    }
  };

  const handleCopyDraft = async () => {
    const text =
      activeChannel === 'email'
        ? `Subject: ${subjectInput}\n\n${messageInput}`
        : messageInput;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center text-amber-700">
            <BellRing size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[var(--color-text-main)]">
              Unified Reminder List
            </h1>
            <p className="text-sm text-[var(--color-text-muted)]">
              Actionable follow-ups across overdue tasks, deadlines, daily reports, and pending reviews.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
          {canDraftToDirectory && (
            <button
              type="button"
              onClick={() => openDirectDraftModal('whatsapp')}
              className="h-10 sm:h-auto justify-center inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-medium whitespace-nowrap hover:bg-emerald-700 transition-colors"
            >
              <Send size={15} className="shrink-0" /> Draft Message
            </button>
          )}
          <button
            type="button"
            onClick={() => void fetchReminders()}
            className={`h-10 sm:h-auto ${canDraftToDirectory || isSuperAdmin ? '' : 'col-span-2 sm:col-span-1'} justify-center inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg bg-[var(--color-bg-card)] border border-gray-200 text-xs sm:text-sm font-medium whitespace-nowrap text-[var(--color-text-main)] hover:bg-gray-50 transition-colors`}
          >
            <RefreshCw size={15} className="shrink-0" /> Refresh
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => void runSchedulerNow()}
              disabled={schedulerRunning}
              className="col-span-2 sm:col-span-1 h-10 sm:h-auto justify-center inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs sm:text-sm font-medium whitespace-nowrap hover:bg-indigo-700 transition-colors disabled:opacity-60"
            >
              <Play size={15} className="shrink-0" /> {schedulerRunning ? 'Running…' : 'Run Jobs Now'}
            </button>
          )}
        </div>
      </div>
      {schedulerResult && (
        <div className={`text-xs px-3 py-1.5 rounded-lg ${schedulerResult.startsWith('✓') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {schedulerResult}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="card p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-medium text-[var(--color-text-muted)] uppercase truncate">
              Total Reminders
            </p>
            <p className="text-xl sm:text-2xl font-bold text-[var(--color-text-main)] mt-1">
              {summary.total}
            </p>
          </div>
          <BellRing size={18} className="text-indigo-600 shrink-0 sm:w-5 sm:h-5" />
        </div>
        <div className="card p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-medium text-[var(--color-text-muted)] uppercase truncate">
              High Priority
            </p>
            <p className="text-xl sm:text-2xl font-bold text-red-600 mt-1">{summary.high}</p>
          </div>
          <AlertTriangle size={18} className="text-red-500 shrink-0 sm:w-5 sm:h-5" />
        </div>
        <div className="col-span-2 sm:col-span-1 card p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-medium text-[var(--color-text-muted)] uppercase truncate">
              Medium Priority
            </p>
            <p className="text-xl sm:text-2xl font-bold text-amber-600 mt-1">{summary.medium}</p>
          </div>
          <Clock size={18} className="text-amber-500 shrink-0 sm:w-5 sm:h-5" />
        </div>
      </div>

      {/* Filters */}
      <div className="card p-4 flex flex-wrap gap-3 items-center">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="w-full sm:w-auto border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="">All Categories</option>
          <option value="overdue_task">Overdue Tasks</option>
          <option value="upcoming_task">Upcoming Deadlines</option>
          <option value="missing_daily_report">Missing Daily Reports</option>
          <option value="pending_review">Pending Reviews</option>
          <option value="report_correction">Report Corrections</option>
        </select>

        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="w-full sm:w-auto border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="">All Severities</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
        </select>
      </div>

      {error && (
        <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-md text-red-700 text-sm">
          {error}
        </div>
      )}

      {/* Reminder List */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <span className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
          </div>
        ) : reminders.length === 0 ? (
          <div className="p-12 text-center text-gray-500 text-sm">
            No pending reminders match your current filters.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {reminders.map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-gray-50/70 transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                        item.severity === 'high'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {item.severity.toUpperCase()}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 font-medium">
                      {CATEGORY_LABELS[item.category]}
                    </span>
                    {item.dueAt && (
                      <span className="text-xs text-gray-400">
                        Due: {formatDateTime(item.dueAt)}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold text-[var(--color-text-main)]">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[var(--color-text-muted)]">{item.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openChannelModal(item, 'whatsapp')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium transition-colors"
                  >
                    <MessageCircle size={14} /> WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => openChannelModal(item, 'email')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-medium transition-colors"
                  >
                    <Mail size={14} /> Email Draft
                  </button>
                  <Link
                    to={item.actionUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 text-xs font-medium transition-colors"
                  >
                    Open <ExternalLink size={12} />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Synced Employee WhatsApp & Email Draft Table */}
      {canDraftToDirectory && contacts.length > 0 && (
        <div className="card overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users size={18} className="text-emerald-600 shrink-0" />
              <div>
                <h2 className="text-sm sm:text-base font-bold text-gray-900">
                  Draft a Message — Synced Employee Contacts
                </h2>
                <p className="text-xs text-gray-500">
                  WhatsApp numbers and working Gmail addresses fetched directly from the database.
                </p>
              </div>
            </div>
            {(() => {
              const tracked = contacts.filter((c) => !isAdminRole(c.role));
              const syncedCount = tracked.filter((c) => Boolean(c.whatsappNumber || c.phone)).length;
              return (
                <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                  {syncedCount} / {tracked.length} synced
                </span>
              );
            })()}
          </div>

          <div className="md:hidden divide-y divide-gray-100">
            {contacts.map((contact) => {
              const wa = contact.whatsappNumber || contact.phone;
              const adminContact = isAdminRole(contact.role);
              return (
                <div key={contact.id} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">{contact.name}</p>
                      <p className="text-xs text-gray-500 truncate">
                        {contact.username ? `@${contact.username} · ` : ''}
                        {contact.role}
                      </p>
                    </div>
                    {(wa || !adminContact) && (
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full font-medium shrink-0 ${
                          wa ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {wa || 'Phone no. not added'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-600 truncate">{contact.email || 'No email added'}</p>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openDirectDraftModal('whatsapp', contact)}
                      className="h-9 justify-center inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium"
                    >
                      <MessageCircle size={13} /> WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => openDirectDraftModal('email', contact)}
                      className="h-9 justify-center inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-medium"
                    >
                      <Mail size={13} /> Email Draft
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100 text-xs uppercase text-gray-500">
                  <th className="px-4 py-3 font-semibold">Employee</th>
                  <th className="px-4 py-3 font-semibold">WhatsApp Number</th>
                  <th className="px-4 py-3 font-semibold">Working Gmail / Email</th>
                  <th className="px-4 py-3 font-semibold text-right">Draft Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm">
                {contacts.map((contact) => {
                  const wa = contact.whatsappNumber || contact.phone;
                  return (
                    <tr key={contact.id} className="hover:bg-gray-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-gray-900">{contact.name}</p>
                        <p className="text-xs text-gray-500">
                          {contact.username ? `@${contact.username} · ` : ''}
                          {contact.role}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        {wa ? (
                          <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            +{wa}
                          </span>
                        ) : isAdminRole(contact.role) ? (
                          <span className="text-xs text-gray-400">—</span>
                        ) : (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">
                            Phone no. not added
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600">
                        {contact.email || <span className="text-amber-600">Not added yet</span>}
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDirectDraftModal('whatsapp', contact)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium transition-colors"
                        >
                          <MessageCircle size={13} /> WhatsApp
                        </button>
                        <button
                          type="button"
                          onClick={() => openDirectDraftModal('email', contact)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-medium transition-colors"
                        >
                          <Mail size={13} /> Email Draft
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Channel Composer Modal */}
      {(activeChannel && (selectedReminder || canDraftToDirectory)) && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                {activeChannel === 'whatsapp' ? (
                  <>
                    <MessageCircle size={18} className="text-emerald-600" /> WhatsApp Reminder
                  </>
                ) : (
                  <>
                    <Mail size={18} className="text-indigo-600" /> Email Reminder Draft
                  </>
                )}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                className="text-gray-400 hover:text-gray-600"
              >
                <X size={20} />
              </button>
            </div>

            {modalError && (
              <div className="bg-red-50 border-l-4 border-red-500 p-3 text-xs text-red-700 rounded">
                {modalError}
              </div>
            )}

            {canDraftToDirectory && contacts.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Employee / @Username (auto-fetches WhatsApp &amp; Gmail from database)
                </label>
                <select
                  value={selectedContactId}
                  onChange={(e) => handleSelectRecipient(e.target.value)}
                  className="w-full p-2 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  <option value="">-- Select employee --</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.username ? `(@${c.username})` : ''}{' '}
                      {c.whatsappNumber || c.phone
                        ? `· +${c.whatsappNumber || c.phone}`
                        : isAdminRole(c.role)
                          ? ''
                          : '· Phone no. not added'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeChannel === 'whatsapp' ? (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Recipient Phone / WhatsApp Number (with country code)
                </label>
                <input
                  type="text"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="e.g. 919876543210"
                  className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Recipient Email
                  </label>
                  <input
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="user@company.com"
                    className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={subjectInput}
                    onChange={(e) => setSubjectInput(e.target.value)}
                    className="w-full p-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Message
              </label>
              <textarea
                rows={5}
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleCopyDraft()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                {copied ? 'Copied' : 'Copy Draft'}
              </button>

              <div className="flex items-center gap-2">
                {activeChannel === 'whatsapp' ? (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void handleLaunchWhatsApp()}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {sending ? 'Opening...' : 'Open WhatsApp'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => void handleLaunchEmail('mailto')}
                      className="px-3 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-semibold disabled:opacity-60"
                    >
                      Mail App
                    </button>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => void handleLaunchEmail('gmail')}
                      className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
                    >
                      {sending ? 'Opening...' : 'Open in Gmail'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
