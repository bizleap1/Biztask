import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  FolderPlus,
  Key,
  Mail,
  Phone,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Video,
  CheckCircle2,
  Clock,
  AlertCircle,
  Copy,
  Eye,
  EyeOff,
} from 'lucide-react';
import api from '../services/api';
import { taskService } from '../services/taskService';
import { normalizeRole } from '../utils/roles';
import { formatDateTime, toDateTimeLocalInput, toIsoFromDateTimeInput } from '../utils/dateTime';

interface ClientContact {
  id: number;
  name: string;
  email?: string | null;
  phone?: string | null;
  designation?: string | null;
  isPrimary: boolean;
}

interface Project {
  id: number;
  name: string;
  description?: string | null;
  status: string;
  departmentId?: number | null;
  department?: { id: number; name: string } | null;
}

interface ClientMembership {
  id: number;
  role: string;
  user: { id: number; name: string; username?: string | null; email?: string | null; role: string };
}

interface AssignedTeamMember {
  id: number;
  name: string;
  role?: string | null;
  designation?: string | null;
  openCount: number;
  completedCount: number;
  totalCount: number;
}

interface TaskStats {
  totalTasks: number;
  completedCount: number;
  openCount: number;
  overdueCount: number;
  dueNext7DaysCount: number;
  completionPct: number;
}

interface SocialOnboardingInfo {
  taskId: number;
  title?: string;
  status: string;
  deadline: string;
  assignee?: { id: number; name: string; role?: string | null; designation?: string | null } | null;
}

interface ClientSummary {
  id: number;
  name: string;
  companyName?: string | null;
  email?: string | null;
  phone?: string | null;
  industry?: string | null;
  status: 'Active' | 'At-Risk' | 'Paused' | 'Churned';
  accountManagerId?: number | null;
  accountManager?: { id: number; name: string; email?: string | null } | null;
  contacts: ClientContact[];
  projects: Project[];
  memberships?: ClientMembership[];
  serviceTags?: string[];
  taskStats?: TaskStats;
  healthStatus?: 'On track' | 'At risk' | 'Paused' | 'Churned';
  assignedTeam?: AssignedTeamMember[];
  nextMeeting?: { id: number; title: string; startAt: string; locationLink?: string | null } | null;
  meetingsNext7Days?: number;
  outstandingAmount?: number;
  socialOnboarding?: SocialOnboardingInfo | null;
}

interface ClientDetail extends ClientSummary {
  brandTasks: any[];
  meetings: any[];
  invoices: any[];
  meetingsHeldCount: number;
}

const HEALTH_PILL: Record<string, string> = {
  'On track': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'At risk': 'bg-rose-50 text-rose-700 border-rose-200',
  Paused: 'bg-amber-50 text-amber-800 border-amber-200',
  Churned: 'bg-gray-100 text-gray-600 border-gray-200',
};

const TASK_STATUS_PILL: Record<string, string> = {
  Pending: 'bg-gray-100 text-gray-700',
  'In Progress': 'bg-blue-50 text-blue-700',
  Submitted: 'bg-purple-50 text-purple-700',
  Approved: 'bg-emerald-50 text-emerald-700',
  Completed: 'bg-emerald-50 text-emerald-700',
  Rejected: 'bg-rose-50 text-rose-700',
  Overdue: 'bg-red-50 text-red-700',
};

const PRIORITY_PILL: Record<string, string> = {
  Urgent: 'bg-red-50 text-red-700 border-red-200',
  High: 'bg-orange-50 text-orange-700 border-orange-200',
  Medium: 'bg-amber-50 text-amber-700 border-amber-200',
  Low: 'bg-gray-50 text-gray-600 border-gray-200',
};

const DEFAULT_MEETING_DATE = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const isSocialMediaCandidate = (u: any) => {
  const role = normalizeRole(u?.role || '');
  const desig = String(u?.designation || '').toLowerCase();
  const dept = String(u?.department?.name || '').toLowerCase();
  return (
    role === 'SocialMediaManager' ||
    desig.includes('social') ||
    desig.includes('smm') ||
    dept.includes('media')
  );
};

export default function Clients() {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentUser = JSON.parse(sessionStorage.getItem('user') || '{}');
  const normalizedRole = normalizeRole(currentUser.role || '');
  const canManageClients = ['SuperAdmin', 'Admin', 'OperationsManager', 'Manager'].includes(normalizedRole);
  const canAssignTasksOrMeetings = ['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead'].includes(normalizedRole);

  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [selectedClient, setSelectedClient] = useState<ClientDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [taskFilter, setTaskFilter] = useState<'open' | 'completed' | 'all'>('open');

  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [portalUsers, setPortalUsers] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [bannerMessage, setBannerMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add / Edit Client Modal
  const [showClientModal, setShowClientModal] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientSummary | null>(null);
  const [clientForm, setClientForm] = useState({
    name: '',
    companyName: '',
    email: '',
    phone: '',
    industry: '',
    status: 'Active',
    accountManagerId: '',
  });
  const [clientError, setClientError] = useState('');

  // Contact, Project, Portal Access Modals
  const [contactClientId, setContactClientId] = useState<number | null>(null);
  const [contactForm, setContactForm] = useState({ name: '', email: '', phone: '', designation: '', isPrimary: false });

  const [projectClientId, setProjectClientId] = useState<number | null>(null);
  const [projectForm, setProjectForm] = useState({ name: '', description: '', departmentId: '', status: 'Active' });

  const [memberClientId, setMemberClientId] = useState<number | null>(null);
  const [memberForm, setMemberForm] = useState({
    mode: 'create' as 'create' | 'existing',
    userId: '',
    name: '',
    username: '',
    email: '',
    password: '',
    role: 'Owner',
  });
  const [memberError, setMemberError] = useState('');
  const [memberSaving, setMemberSaving] = useState(false);
  const [showMemberPassword, setShowMemberPassword] = useState(false);
  const [createdPortalCreds, setCreatedPortalCreds] = useState<{
    clientLabel: string;
    username: string;
    password: string;
  } | null>(null);

  // Schedule Meeting Modal (Image 4)
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [meetingSaving, setMeetingSaving] = useState(false);
  const [meetingError, setMeetingError] = useState('');
  const [meetingForm, setMeetingForm] = useState({
    title: '',
    clientId: '',
    date: DEFAULT_MEETING_DATE(),
    time: '11:00',
    platform: 'Google Meet',
    durationMinutes: '30',
    locationLink: '',
    inPersonLocation: '2 Wardha Road, Nagpur',
    attendeeIds: [] as number[],
    inviteEmails: '',
    agenda: '',
    repeatWeekly: false,
  });

  // Start Social Media Onboarding Modal (Image 5)
  const [showOnboardingModal, setShowOnboardingModal] = useState(false);
  const [onboardingSaving, setOnboardingSaving] = useState(false);
  const [onboardingError, setOnboardingError] = useState('');
  const [onboardingForm, setOnboardingForm] = useState({
    clientId: '',
    socialMediaManagerId: '',
    deadlineHours: '48',
    notes: '',
  });

  // New Task Modal (pre-bound to current client/brand)
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [taskSaving, setTaskSaving] = useState(false);
  const [taskError, setTaskError] = useState('');
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    departmentId: '',
    category: 'General',
    projectId: '',
    assignedToId: '',
    priority: 'Medium',
    deadline: toDateTimeLocalInput(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)),
    clientVisible: true,
  });

  const loadClientDetail = useCallback(async (clientId: number, silent = false) => {
    if (!silent) setDetailLoading(true);
    try {
      const { data } = await api.get(`/clients/${clientId}`);
      setSelectedClient(data);
    } catch (err: any) {
      setBannerMessage({ type: 'error', text: err.response?.data?.message || 'Unable to load client details.' });
      setSelectedClient(null);
    } finally {
      if (!silent) setDetailLoading(false);
    }
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [clientsRes, assignableRes, allUsersRes, deptsRes] = await Promise.all([
        api.get('/clients'),
        api.get('/users/assignable').catch(() => api.get('/users')),
        api.get('/users').catch(() => ({ data: [] })),
        api.get('/users/departments'),
      ]);
      setClients(Array.isArray(clientsRes.data) ? clientsRes.data : []);
      const assignableList = (Array.isArray(assignableRes.data) ? assignableRes.data : []).filter(
        (u: any) => u.isActive !== false && normalizeRole(u.role) !== 'ClientUser'
      );
      setAllUsers(assignableList);

      const rawPortalList = (
        Array.isArray(allUsersRes.data) && allUsersRes.data.length
          ? allUsersRes.data
          : Array.isArray(assignableRes.data)
          ? assignableRes.data
          : []
      ).filter((u: any) => u.isActive !== false);
      rawPortalList.sort((a: any, b: any) => {
        const aIsClient = normalizeRole(a.role) === 'ClientUser' ? 0 : 1;
        const bIsClient = normalizeRole(b.role) === 'ClientUser' ? 0 : 1;
        return aIsClient - bIsClient || String(a.name || '').localeCompare(String(b.name || ''));
      });
      setPortalUsers(rawPortalList);
      setDepartments(Array.isArray(deptsRes.data) ? deptsRes.data : []);
    } catch (err) {
      console.error('Failed to load clients', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    const cid = Number(searchParams.get('clientId'));
    if (Number.isInteger(cid) && cid > 0) {
      void loadClientDetail(cid);
    } else {
      setSelectedClient(null);
    }
  }, [searchParams, loadClientDetail]);

  const openClientDetail = (clientId: number) => {
    setBannerMessage(null);
    setTaskFilter('open');
    setSearchParams({ clientId: String(clientId) });
  };

  const closeClientDetail = () => {
    setSearchParams({});
    setSelectedClient(null);
    void fetchData();
  };

  // Top KPI totals across all clients (Image 2)
  const overviewStats = useMemo(() => {
    const totalClients = clients.length;
    const atRisk = clients.filter((c) => c.healthStatus === 'At risk').length;
    const meetings7d = clients.reduce((sum, c) => sum + (c.meetingsNext7Days || 0), 0);
    const tasksDue7d = clients.reduce((sum, c) => sum + (c.taskStats?.dueNext7DaysCount || 0), 0);
    return { totalClients, atRisk, meetings7d, tasksDue7d };
  }, [clients]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => {
      const hay = [
        c.companyName,
        c.name,
        c.industry,
        c.accountManager?.name,
        ...(c.serviceTags || []),
        ...(c.assignedTeam?.map((m) => m.name) || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [clients, search]);

  const smmOptions = useMemo(() => {
    const preferred = allUsers.filter(isSocialMediaCandidate);
    const others = allUsers.filter((u) => !isSocialMediaCandidate(u));
    return [...preferred, ...others];
  }, [allUsers]);

  const openCreateClient = () => {
    setEditingClient(null);
    setClientForm({ name: '', companyName: '', email: '', phone: '', industry: '', status: 'Active', accountManagerId: '' });
    setClientError('');
    setShowClientModal(true);
  };

  const openEditClient = (c: ClientSummary) => {
    setEditingClient(c);
    setClientForm({
      name: c.name,
      companyName: c.companyName || '',
      email: c.email || '',
      phone: c.phone || '',
      industry: c.industry || '',
      status: c.status,
      accountManagerId: c.accountManagerId ? String(c.accountManagerId) : '',
    });
    setClientError('');
    setShowClientModal(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setClientError('');
    try {
      const payload = {
        ...clientForm,
        accountManagerId: clientForm.accountManagerId ? Number(clientForm.accountManagerId) : null,
      };
      if (editingClient) {
        await api.put(`/clients/${editingClient.id}`, payload);
        if (selectedClient?.id === editingClient.id) {
          await loadClientDetail(editingClient.id, true);
        }
      } else {
        await api.post('/clients', payload);
      }
      setShowClientModal(false);
      await fetchData();
    } catch (err: any) {
      setClientError(err.response?.data?.message || 'Failed to save client');
    }
  };

  const handleArchiveClient = async (c: ClientSummary) => {
    if (!window.confirm(`Archive client "${c.companyName || c.name}"?`)) return;
    try {
      await api.delete(`/clients/${c.id}`);
      if (selectedClient?.id === c.id) {
        closeClientDetail();
      } else {
        await fetchData();
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to archive client');
    }
  };

  const openScheduleMeetingModal = (client: ClientSummary) => {
    setMeetingError('');
    setMeetingForm({
      title: '',
      clientId: String(client.id),
      date: DEFAULT_MEETING_DATE(),
      time: '11:00',
      platform: 'Google Meet',
      durationMinutes: '30',
      locationLink: '',
      inPersonLocation: '2 Wardha Road, Nagpur',
      attendeeIds: client.accountManagerId ? [client.accountManagerId] : [],
      inviteEmails: client.email || client.contacts?.[0]?.email || '',
      agenda: '',
      repeatWeekly: false,
    });
    setShowMeetingModal(true);
  };

  const handleSaveMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setMeetingError('');
    if (!meetingForm.title.trim()) {
      setMeetingError('Meeting title is required.');
      return;
    }
    if (!meetingForm.date || !meetingForm.time) {
      setMeetingError('Date and time are required.');
      return;
    }
    const startAt = new Date(`${meetingForm.date}T${meetingForm.time}:00`);
    if (Number.isNaN(startAt.getTime())) {
      setMeetingError('Invalid meeting date or time.');
      return;
    }
    const linkOrLocation =
      meetingForm.platform === 'In-Person'
        ? meetingForm.inPersonLocation.trim()
        : meetingForm.locationLink.trim() || meetingForm.inPersonLocation.trim();

    const extraNotes: string[] = [];
    if (meetingForm.platform) extraNotes.push(`Platform: ${meetingForm.platform}`);
    if (meetingForm.inviteEmails.trim()) extraNotes.push(`Invites: ${meetingForm.inviteEmails.trim()}`);

    setMeetingSaving(true);
    try {
      await api.post('/meetings', {
        title: meetingForm.title.trim(),
        clientId: meetingForm.clientId ? Number(meetingForm.clientId) : undefined,
        startAt: startAt.toISOString(),
        durationMinutes: Number(meetingForm.durationMinutes) || 30,
        locationLink: linkOrLocation || undefined,
        agenda: meetingForm.agenda.trim() || undefined,
        description: extraNotes.length ? extraNotes.join(' · ') : undefined,
        repeatWeekly: meetingForm.repeatWeekly,
        attendeeIds: meetingForm.attendeeIds,
      });
      setShowMeetingModal(false);
      setBannerMessage({ type: 'success', text: 'Meeting scheduled and linked to this client.' });
      if (selectedClient) await loadClientDetail(selectedClient.id, true);
      await fetchData();
    } catch (err: any) {
      setMeetingError(err.response?.data?.message || 'Failed to schedule meeting.');
    } finally {
      setMeetingSaving(false);
    }
  };

  const openOnboardingModal = (client: ClientSummary) => {
    setOnboardingError('');
    setOnboardingForm({
      clientId: String(client.id),
      socialMediaManagerId: smmOptions[0] ? String(smmOptions[0].id) : '',
      deadlineHours: '48',
      notes: '',
    });
    setShowOnboardingModal(true);
  };

  const handleSaveOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setOnboardingError('');
    if (!onboardingForm.clientId || !onboardingForm.socialMediaManagerId) {
      setOnboardingError('Please select a Social Media Manager.');
      return;
    }
    setOnboardingSaving(true);
    try {
      await api.post(`/clients/${onboardingForm.clientId}/social-onboarding`, {
        socialMediaManagerId: Number(onboardingForm.socialMediaManagerId),
        deadlineHours: Number(onboardingForm.deadlineHours) || 48,
        notes: onboardingForm.notes.trim() || undefined,
      });
      setShowOnboardingModal(false);
      setBannerMessage({ type: 'success', text: 'Social media onboarding task assigned and linked to this client.' });
      if (selectedClient) await loadClientDetail(selectedClient.id, true);
      await fetchData();
    } catch (err: any) {
      setOnboardingError(err.response?.data?.message || 'Failed to start onboarding.');
    } finally {
      setOnboardingSaving(false);
    }
  };

  const openNewBrandTaskModal = (client: ClientSummary) => {
    setTaskError('');
    setTaskForm({
      title: '',
      description: '',
      departmentId: departments[0]?.id ? String(departments[0].id) : '',
      category: 'General',
      projectId: client.projects?.[0]?.id ? String(client.projects[0].id) : '',
      assignedToId: client.accountManagerId ? String(client.accountManagerId) : '',
      priority: 'Medium',
      deadline: toDateTimeLocalInput(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)),
      clientVisible: true,
    });
    setShowTaskModal(true);
  };

  const handleCreateBrandTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    setTaskError('');
    if (!taskForm.title.trim() || !taskForm.departmentId) {
      setTaskError('Task title and department are required.');
      return;
    }
    setTaskSaving(true);
    try {
      await taskService.createTask({
        title: taskForm.title.trim(),
        description: taskForm.description.trim() || taskForm.title.trim(),
        departmentId: Number(taskForm.departmentId),
        category: taskForm.category || 'General',
        projectId: taskForm.projectId ? Number(taskForm.projectId) : undefined,
        clientId: selectedClient.id,
        clientName: selectedClient.companyName || selectedClient.name,
        assignedToId: taskForm.assignedToId ? Number(taskForm.assignedToId) : undefined,
        priority: taskForm.priority,
        deadline: toIsoFromDateTimeInput(taskForm.deadline),
        proofRequired: true,
        clientVisible: taskForm.clientVisible,
      });
      setShowTaskModal(false);
      setBannerMessage({ type: 'success', text: 'Brand task created and visible to client & assignee.' });
      await loadClientDetail(selectedClient.id, true);
      await fetchData();
    } catch (err: any) {
      setTaskError(err.response?.data?.message || 'Failed to create task.');
    } finally {
      setTaskSaving(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactClientId) return;
    try {
      await api.post(`/clients/${contactClientId}/contacts`, contactForm);
      setContactClientId(null);
      setContactForm({ name: '', email: '', phone: '', designation: '', isPrimary: false });
      if (selectedClient) await loadClientDetail(selectedClient.id, true);
      await fetchData();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to add contact');
    }
  };

  const handleDeleteContact = async (clientId: number, contactId: number) => {
    if (!window.confirm('Remove this contact?')) return;
    try {
      await api.delete(`/clients/${clientId}/contacts/${contactId}`);
      if (selectedClient) await loadClientDetail(selectedClient.id, true);
      await fetchData();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to remove contact');
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectClientId) return;
    try {
      await api.post('/projects', {
        name: projectForm.name,
        description: projectForm.description,
        clientId: projectClientId,
        departmentId: projectForm.departmentId ? Number(projectForm.departmentId) : null,
        status: projectForm.status,
      });
      setProjectClientId(null);
      setProjectForm({ name: '', description: '', departmentId: '', status: 'Active' });
      if (selectedClient) await loadClientDetail(selectedClient.id, true);
      await fetchData();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to create project');
    }
  };

  const openGrantAccessModal = (client: ClientSummary) => {
    const rawBase = (client.companyName || client.name || 'client')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '')
      .slice(0, 24);
    setMemberError('');
    setShowMemberPassword(false);
    setMemberForm({
      mode: 'create',
      userId: '',
      name: client.name || client.companyName || '',
      username: rawBase.length >= 3 ? rawBase : `${rawBase || 'client'}.portal`,
      email: client.email || client.contacts?.[0]?.email || '',
      password: '',
      role: 'Owner',
    });
    setMemberClientId(client.id);
  };

  const generateClientPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#';
    let pwd = '';
    for (let i = 0; i < 10; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setMemberForm((prev) => ({ ...prev, password: pwd }));
    setShowMemberPassword(true);
  };

  const handleGrantMembership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberClientId) return;
    setMemberError('');

    if (memberForm.mode === 'existing') {
      if (!memberForm.userId) {
        setMemberError('Please select a user.');
        return;
      }
    } else {
      if (!memberForm.username.trim() || memberForm.username.trim().length < 3) {
        setMemberError('Username must be at least 3 characters.');
        return;
      }
      if (!memberForm.password || memberForm.password.length < 6) {
        setMemberError('Password must be at least 6 characters.');
        return;
      }
    }

    setMemberSaving(true);
    try {
      const payload =
        memberForm.mode === 'existing'
          ? { userId: Number(memberForm.userId), role: memberForm.role }
          : {
              username: memberForm.username.trim(),
              password: memberForm.password,
              name: memberForm.name.trim() || undefined,
              email: memberForm.email.trim() || undefined,
              role: memberForm.role,
            };

      const { data } = await api.post(`/clients/${memberClientId}/memberships`, payload);
      if (memberForm.mode === 'create') {
        const targetClient = selectedClient || clients.find((c) => c.id === memberClientId);
        setCreatedPortalCreds({
          clientLabel: targetClient?.companyName || targetClient?.name || 'Client',
          username: data?.user?.username || memberForm.username.trim().toLowerCase(),
          password: memberForm.password,
        });
      }
      setMemberClientId(null);
      setBannerMessage({
        type: 'success',
        text:
          memberForm.mode === 'create'
            ? `Created Client Portal login (@${data?.user?.username || memberForm.username.trim()}).`
            : 'Portal access granted to existing user.',
      });
      if (selectedClient) await loadClientDetail(selectedClient.id, true);
      await fetchData();
    } catch (err: any) {
      setMemberError(err.response?.data?.message || 'Failed to grant portal access');
    } finally {
      setMemberSaving(false);
    }
  };

  const handleRevokeMembership = async (clientId: number, userId: number, userName: string) => {
    if (!window.confirm(`Revoke portal access for ${userName}?`)) return;
    try {
      await api.delete(`/clients/${clientId}/memberships/${userId}`);
      if (selectedClient) await loadClientDetail(selectedClient.id, true);
      await fetchData();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to revoke portal access');
    }
  };

  // Filtered tasks inside Client Detail
  const visibleBrandTasks = useMemo(() => {
    if (!selectedClient) return [];
    const list = selectedClient.brandTasks || [];
    if (taskFilter === 'open') {
      return list.filter((t) => !['Approved', 'Completed'].includes(t.status));
    }
    if (taskFilter === 'completed') {
      return list.filter((t) => ['Approved', 'Completed'].includes(t.status));
    }
    return list;
  }, [selectedClient, taskFilter]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <span className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {bannerMessage && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-2 p-3 rounded-xl border text-sm ${
            bannerMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {bannerMessage.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            {bannerMessage.text}
          </span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-xs font-semibold opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {createdPortalCreds && (
        <div className="bg-purple-50 border border-purple-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-purple-900">
              Client Portal Credentials Ready — {createdPortalCreds.clientLabel}
            </p>
            <p className="text-xs text-purple-800 font-mono">
              Username: <strong>{createdPortalCreds.username}</strong> &nbsp;|&nbsp; Password:{' '}
              <strong>{createdPortalCreds.password}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const text = `BizLeap Client Portal Login (${createdPortalCreds.clientLabel})\nUsername: ${createdPortalCreds.username}\nPassword: ${createdPortalCreds.password}`;
                void navigator.clipboard?.writeText(text);
                setBannerMessage({ type: 'success', text: 'Client portal credentials copied to clipboard.' });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold"
            >
              <Copy size={12} /> Copy
            </button>
            <button
              type="button"
              onClick={() => setCreatedPortalCreds(null)}
              className="text-xs text-purple-700 hover:underline px-2"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* VIEW 2: CLIENT DETAIL WORKSPACE (Matches Image 3) */}
      {selectedClient ? (
        detailLoading ? (
          <div className="flex items-center justify-center h-64">
            <span className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900" />
          </div>
        ) : (
          <div className="space-y-5">
            <button
              type="button"
              onClick={closeClientDetail}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800"
            >
              <ArrowLeft size={14} /> All clients
            </button>

            {/* Detail Header */}
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight truncate">
                  {selectedClient.companyName || selectedClient.name}
                </h1>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`px-2.5 py-0.5 rounded-full border font-semibold ${
                      HEALTH_PILL[selectedClient.healthStatus || 'On track'] || HEALTH_PILL['On track']
                    }`}
                  >
                    {selectedClient.healthStatus || 'On track'}
                  </span>
                  {(selectedClient.serviceTags || []).map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-700 font-medium"
                    >
                      {tag}
                    </span>
                  ))}
                  <span className="text-gray-500">
                    Owner:{' '}
                    <strong className="text-gray-700 font-medium">
                      {selectedClient.accountManager?.name || selectedClient.assignedTeam?.[0]?.name || 'Unassigned'}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canManageClients && (
                  <button
                    type="button"
                    onClick={() => openEditClient(selectedClient)}
                    className="h-9 px-4 rounded-full border border-gray-300 bg-white hover:bg-gray-50 text-xs sm:text-sm font-medium text-gray-800"
                  >
                    Edit
                  </button>
                )}
                {canAssignTasksOrMeetings && (
                  <>
                    <button
                      type="button"
                      onClick={() => openScheduleMeetingModal(selectedClient)}
                      className="h-9 px-4 rounded-full border border-gray-300 bg-white hover:bg-gray-50 text-xs sm:text-sm font-medium text-gray-800"
                    >
                      Schedule meeting
                    </button>
                    <button
                      type="button"
                      onClick={() => openNewBrandTaskModal(selectedClient)}
                      className="h-9 px-4 rounded-full bg-[#111111] hover:bg-gray-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1"
                    >
                      New task <Plus size={15} />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Detail 4 KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white border border-gray-200/90 rounded-2xl p-4 shadow-2xs">
                <p className="text-xs font-medium text-gray-500">Tasks done</p>
                <p className="text-2xl font-bold text-gray-900 mt-1.5">
                  {selectedClient.taskStats && selectedClient.taskStats.totalTasks > 0
                    ? `${selectedClient.taskStats.completedCount}/${selectedClient.taskStats.totalTasks}`
                    : '—'}
                </p>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {selectedClient.taskStats && selectedClient.taskStats.totalTasks > 0
                    ? `${selectedClient.taskStats.completionPct}% complete`
                    : 'No brand tasks yet'}
                </p>
              </div>
              <div className="bg-white border border-gray-200/90 rounded-2xl p-4 shadow-2xs">
                <p className="text-xs font-medium text-gray-500">Open tasks</p>
                <p className="text-2xl font-bold text-gray-900 mt-1.5">
                  {selectedClient.taskStats?.openCount ?? 0}
                </p>
                <p className={`text-[11px] mt-0.5 ${(selectedClient.taskStats?.overdueCount || 0) > 0 ? 'text-rose-600 font-semibold' : 'text-gray-400'}`}>
                  {selectedClient.taskStats?.overdueCount ?? 0} overdue
                </p>
              </div>
              <div className="bg-white border border-gray-200/90 rounded-2xl p-4 shadow-2xs">
                <p className="text-xs font-medium text-gray-500">Meetings held</p>
                <p className="text-2xl font-bold text-gray-900 mt-1.5">
                  {selectedClient.meetingsHeldCount ?? 0}
                </p>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {selectedClient.meetings?.length || 0} total linked
                </p>
              </div>
              <div className="bg-white border border-gray-200/90 rounded-2xl p-4 shadow-2xs">
                <p className="text-xs font-medium text-gray-500">Outstanding invoices</p>
                <p className="text-2xl font-bold text-gray-900 mt-1.5 truncate">
                  ₹{(selectedClient.outstandingAmount || 0).toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {selectedClient.invoices?.length || 0} invoice(s) on file
                </p>
              </div>
            </div>

            {/* Detail Main 2-Column Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Wide Column */}
              <div className="lg:col-span-8 space-y-5">
                {/* Brand Tasks Card */}
                <div className="bg-white border border-gray-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-gray-900 text-base">
                        {taskFilter === 'open' ? 'Open tasks' : taskFilter === 'completed' ? 'Completed tasks' : 'All brand tasks'}
                      </h2>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Tasks assigned to team members strictly for{' '}
                        <strong>{selectedClient.companyName || selectedClient.name}</strong>.
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg border border-gray-200 p-0.5 text-xs bg-gray-50">
                      {([
                        ['open', `Open (${selectedClient.taskStats?.openCount ?? 0})`],
                        ['completed', `Done (${selectedClient.taskStats?.completedCount ?? 0})`],
                        ['all', `All (${selectedClient.brandTasks?.length ?? 0})`],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setTaskFilter(key)}
                          className={`px-2.5 py-1 rounded-md font-medium transition ${
                            taskFilter === key ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500 hover:text-gray-900'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Assigned Employees on this brand */}
                  {(selectedClient.assignedTeam?.length || 0) > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pb-1">
                      <span className="text-[11px] font-medium text-gray-500 mr-1">Assigned team:</span>
                      {selectedClient.assignedTeam!.map((member) => (
                        <span
                          key={member.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-100 text-gray-800 text-[11px] font-medium"
                        >
                          <span>{member.name}</span>
                          <span className="text-gray-500">
                            ({member.openCount} open · {member.completedCount} done)
                          </span>
                        </span>
                      ))}
                    </div>
                  )}

                  {visibleBrandTasks.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-6">
                      {taskFilter === 'open' ? 'No open tasks.' : 'No tasks in this view.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-gray-100">
                      {visibleBrandTasks.map((t: any) => {
                        const isOverdue =
                          !['Approved', 'Completed'].includes(t.status) &&
                          t.deadline &&
                          new Date(t.deadline).getTime() < Date.now();
                        return (
                          <div key={t.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Link
                                  to={`/tasks/${t.id}`}
                                  className="font-semibold text-sm text-gray-900 hover:text-indigo-600 hover:underline"
                                >
                                  {t.title}
                                </Link>
                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${TASK_STATUS_PILL[t.status] || 'bg-gray-100 text-gray-700'}`}>
                                  {t.status}
                                </span>
                                <span className={`px-2 py-0.5 rounded border text-[11px] font-medium ${PRIORITY_PILL[t.priority] || PRIORITY_PILL.Medium}`}>
                                  {t.priority}
                                </span>
                              </div>
                              {t.description && t.description.trim() !== t.title.trim() && (
                                <p className="text-xs text-gray-500 line-clamp-1">{t.description}</p>
                              )}
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
                                <span>
                                  Assignee: <strong className="text-gray-700">{t.assignedTo?.name || 'Unassigned'}</strong>
                                  {t.assignedTo?.designation ? ` (${t.assignedTo.designation})` : ''}
                                </span>
                                {t.project?.name && <span>· Project: {t.project.name}</span>}
                                {t.category && <span>· {t.category}</span>}
                              </div>
                            </div>
                            <div className="text-left sm:text-right shrink-0">
                              <p className={`text-xs font-medium ${isOverdue ? 'text-rose-600 font-semibold' : 'text-gray-600'}`}>
                                {isOverdue ? 'Overdue · ' : 'Due: '}
                                {formatDateTime(t.deadline)}
                              </p>
                              <Link
                                to={`/tasks/${t.id}`}
                                className="text-[11px] text-indigo-600 hover:underline font-medium"
                              >
                                Open task →
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Meetings Card */}
                <div className="bg-white border border-gray-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-bold text-gray-900 text-base">Meetings</h2>
                    {canAssignTasksOrMeetings && (
                      <button
                        type="button"
                        onClick={() => openScheduleMeetingModal(selectedClient)}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        + Schedule meeting
                      </button>
                    )}
                  </div>
                  {!selectedClient.meetings || selectedClient.meetings.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-6">No meetings yet.</p>
                  ) : (
                    <div className="divide-y divide-gray-100">
                      {selectedClient.meetings.map((m: any) => {
                        const isUrl = typeof m.locationLink === 'string' && /^https?:\/\//i.test(m.locationLink);
                        return (
                          <div key={m.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-sm text-gray-900">{m.title}</span>
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-700">
                                  {m.status}
                                </span>
                              </div>
                              <p className="text-xs text-gray-500">
                                {formatDateTime(m.startAt)} · {m.durationMinutes || 30} min
                                {m.agenda ? ` · ${m.agenda}` : ''}
                              </p>
                            </div>
                            {m.locationLink && (
                              isUrl ? (
                                <a
                                  href={m.locationLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline shrink-0"
                                >
                                  <Video size={13} /> Join link <ExternalLink size={11} />
                                </a>
                              ) : (
                                <span className="text-xs text-gray-500 shrink-0">{m.locationLink}</span>
                              )
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Projects & Workstreams Card */}
                <div className="bg-white border border-gray-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-bold text-gray-900 text-base">Projects &amp; Workstreams</h2>
                    {canManageClients && (
                      <button
                        type="button"
                        onClick={() => setProjectClientId(selectedClient.id)}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
                      >
                        <FolderPlus size={13} /> Add project
                      </button>
                    )}
                  </div>
                  {!selectedClient.projects || selectedClient.projects.length === 0 ? (
                    <p className="text-sm text-gray-400 py-3 text-center">No active projects added yet.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {selectedClient.projects.map((p) => (
                        <div key={p.id} className="p-3 rounded-xl border border-gray-100 bg-gray-50/70 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-gray-900 truncate">{p.name}</p>
                            {p.department?.name && (
                              <p className="text-[11px] text-gray-500">{p.department.name}</p>
                            )}
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-700 shrink-0">
                            {p.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Narrow Sidebar Column */}
              <div className="lg:col-span-4 space-y-5">
                {/* Next Meeting */}
                <div className="bg-white border border-gray-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-2.5">
                  <h2 className="font-bold text-gray-900 text-base">Next meeting</h2>
                  {selectedClient.nextMeeting ? (
                    <div className="space-y-1.5">
                      <p className="font-semibold text-sm text-gray-900">{selectedClient.nextMeeting.title}</p>
                      <p className="text-xs text-gray-500 flex items-center gap-1.5">
                        <Calendar size={13} className="text-indigo-600" />
                        {formatDateTime(selectedClient.nextMeeting.startAt)}
                      </p>
                      {selectedClient.nextMeeting.locationLink && /^https?:\/\//i.test(selectedClient.nextMeeting.locationLink) && (
                        <a
                          href={selectedClient.nextMeeting.locationLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline pt-1"
                        >
                          <Video size={13} /> Open meeting link <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500">Not scheduled.</p>
                  )}
                </div>

                {/* Social Media Onboarding Card (Image 3 & Image 5) */}
                <div className="bg-white border border-gray-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
                  <h2 className="font-bold text-gray-900 text-base">Social media</h2>
                  {selectedClient.socialOnboarding ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-800 flex items-center gap-1.5">
                          <Sparkles size={14} className="text-indigo-600" /> Onboarding Active
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${TASK_STATUS_PILL[selectedClient.socialOnboarding.status] || 'bg-gray-100 text-gray-700'}`}>
                          {selectedClient.socialOnboarding.status}
                        </span>
                      </div>
                      <p className="text-xs text-gray-600">
                        SMM: <strong>{selectedClient.socialOnboarding.assignee?.name || 'Unassigned'}</strong>
                      </p>
                      <p className="text-xs text-gray-500 flex items-center gap-1">
                        <Clock size={12} /> Due: {formatDateTime(selectedClient.socialOnboarding.deadline)}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Link
                          to={`/tasks/${selectedClient.socialOnboarding.taskId}`}
                          className="text-xs font-semibold text-indigo-600 hover:underline"
                        >
                          View onboarding task →
                        </Link>
                        {canAssignTasksOrMeetings && (
                          <button
                            type="button"
                            onClick={() => openOnboardingModal(selectedClient)}
                            className="text-xs font-medium text-gray-600 hover:text-gray-900 ml-auto"
                          >
                            Reassign / New
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm text-gray-500">No social media onboarding yet.</p>
                      {canAssignTasksOrMeetings && (
                        <button
                          type="button"
                          onClick={() => openOnboardingModal(selectedClient)}
                          className="px-4 py-2 rounded-full bg-[#111111] hover:bg-gray-800 text-white text-xs sm:text-sm font-semibold transition"
                        >
                          Start onboarding
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* Client Contact & Portal Access Card */}
                <div className="bg-white border border-gray-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-bold text-gray-900 text-base">Client contact</h2>
                    {canManageClients && (
                      <button
                        type="button"
                        onClick={() => setContactClientId(selectedClient.id)}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
                      >
                        <UserPlus size={13} /> Add
                      </button>
                    )}
                  </div>

                  {(selectedClient.email || selectedClient.phone) && (
                    <div className="text-xs text-gray-600 space-y-1 pb-2 border-b border-gray-100">
                      {selectedClient.email && (
                        <p className="flex items-center gap-1.5">
                          <Mail size={13} className="text-gray-400" /> {selectedClient.email}
                        </p>
                      )}
                      {selectedClient.phone && (
                        <p className="flex items-center gap-1.5">
                          <Phone size={13} className="text-gray-400" /> {selectedClient.phone}
                        </p>
                      )}
                    </div>
                  )}

                  {selectedClient.contacts.length === 0 ? (
                    <p className="text-xs text-gray-400">No individual contacts saved yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {selectedClient.contacts.map((ct) => (
                        <div key={ct.id} className="p-2.5 rounded-xl bg-gray-50 border border-gray-100 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-gray-900">
                              {ct.name}{' '}
                              {ct.isPrimary && (
                                <span className="ml-1 text-[10px] bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded">
                                  Primary
                                </span>
                              )}
                            </p>
                            {ct.designation && <p className="text-[11px] text-gray-500">{ct.designation}</p>}
                            {ct.email && <p className="text-[11px] text-gray-500 truncate">{ct.email}</p>}
                            {ct.phone && <p className="text-[11px] text-gray-500">{ct.phone}</p>}
                          </div>
                          {canManageClients && (
                            <button
                              type="button"
                              onClick={() => handleDeleteContact(selectedClient.id, ct.id)}
                              className="text-red-400 hover:text-red-600 p-1"
                              title="Remove contact"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Portal Access Memberships */}
                  <div className="pt-2 border-t border-gray-100 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                        <Key size={12} className="text-purple-600" /> Client Portal Access
                      </span>
                      {canManageClients && (
                        <button
                          type="button"
                          onClick={() => openGrantAccessModal(selectedClient)}
                          className="text-[11px] font-semibold text-purple-600 hover:underline"
                        >
                          + Grant access
                        </button>
                      )}
                    </div>
                    {!selectedClient.memberships || selectedClient.memberships.length === 0 ? (
                      <p className="text-[11px] text-gray-400">No portal login linked yet.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {selectedClient.memberships.map((m) => (
                          <div key={m.id} className="flex items-center justify-between gap-2 text-xs bg-purple-50/50 border border-purple-100 rounded-lg px-2.5 py-1.5">
                            <div className="min-w-0">
                              <p className="font-medium text-gray-900 truncate">{m.user.name}</p>
                              <p className="text-[10px] text-gray-500 truncate">
                                {m.user.username ? `@${m.user.username}` : ''}
                                {m.user.username && m.user.email ? ' · ' : ''}
                                {m.user.email || ''}
                              </p>
                            </div>
                            {canManageClients && (
                              <button
                                type="button"
                                onClick={() => handleRevokeMembership(selectedClient.id, m.user.id, m.user.name)}
                                className="text-[11px] font-medium text-red-600 hover:underline shrink-0"
                              >
                                Revoke
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {canManageClients && (
                    <div className="pt-2 border-t border-gray-100 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleArchiveClient(selectedClient)}
                        className="text-xs text-red-500 hover:text-red-700 font-medium inline-flex items-center gap-1"
                      >
                        <Trash2 size={12} /> Archive client
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      ) : (
        /* VIEW 1: CLIENTS CARDS GRID OVERVIEW (Matches Image 2) */
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight">Clients</h1>
              <p className="text-xs sm:text-sm text-gray-500 mt-1">
                Every client&apos;s work, meetings and health in one place.
              </p>
            </div>
            {canManageClients && (
              <button
                type="button"
                onClick={openCreateClient}
                className="h-10 px-5 rounded-full bg-[#111111] hover:bg-gray-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-xs"
              >
                Add client <Plus size={16} />
              </button>
            )}
          </div>

          {/* Top 4 KPI Stat Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-gray-200/90 rounded-2xl p-4 shadow-2xs">
              <p className="text-xs font-medium text-gray-500">Clients</p>
              <p className="text-2xl sm:text-3xl font-bold text-gray-900 mt-2">{overviewStats.totalClients}</p>
            </div>
            <div className="bg-white border border-gray-200/90 rounded-2xl p-4 shadow-2xs">
              <p className="text-xs font-medium text-gray-500">At risk</p>
              <p className={`text-2xl sm:text-3xl font-bold mt-2 ${overviewStats.atRisk > 0 ? 'text-rose-600' : 'text-gray-900'}`}>
                {overviewStats.atRisk}
              </p>
              <p className="text-[11px] text-gray-400 mt-1">2+ overdue tasks</p>
            </div>
            <div className="bg-white border border-gray-200/90 rounded-2xl p-4 shadow-2xs">
              <p className="text-xs font-medium text-gray-500">Client meetings (7 days)</p>
              <p className="text-2xl sm:text-3xl font-bold text-gray-900 mt-2">{overviewStats.meetings7d}</p>
            </div>
            <div className="bg-white border border-gray-200/90 rounded-2xl p-4 shadow-2xs">
              <p className="text-xs font-medium text-gray-500">Client tasks due (7 days)</p>
              <p className="text-2xl sm:text-3xl font-bold text-amber-700 mt-2">{overviewStats.tasksDue7d}</p>
            </div>
          </div>

          {/* Search Clients Bar */}
          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search clients..."
              className="w-full h-11 pl-10 pr-4 text-sm bg-white border border-gray-200/90 rounded-xl focus:outline-none focus:ring-2 focus:ring-gray-200"
            />
          </div>

          {/* Client Cards Grid */}
          {filteredClients.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-2xl py-16 text-center space-y-2">
              <p className="text-sm font-medium text-gray-600">
                {search ? 'No matching clients found.' : 'No clients yet.'}
              </p>
              {canManageClients && !search && (
                <p className="text-xs text-gray-400">Click &ldquo;Add client +&rdquo; to add your first brand.</p>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredClients.map((client) => {
                const stats = client.taskStats || {
                  totalTasks: 0,
                  completedCount: 0,
                  openCount: 0,
                  overdueCount: 0,
                  dueNext7DaysCount: 0,
                  completionPct: 0,
                };
                const displayBrand = client.companyName || client.name;
                const subtitleTags = client.serviceTags?.length
                  ? client.serviceTags.join(' · ')
                  : client.companyName && client.name !== client.companyName
                  ? client.name
                  : 'General deliverables';
                const ownerLabel =
                  client.accountManager?.name ||
                  client.assignedTeam?.[0]?.name ||
                  'Unassigned';
                const health = client.healthStatus || 'On track';

                return (
                  <div
                    key={client.id}
                    onClick={() => openClientDetail(client.id)}
                    className="bg-white border border-gray-200/90 hover:border-gray-300 rounded-2xl p-5 shadow-2xs hover:shadow-sm transition cursor-pointer flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="font-bold text-base text-gray-900 truncate">{displayBrand}</h2>
                          <p className="text-xs text-gray-500 truncate mt-0.5">{subtitleTags}</p>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold shrink-0 ${
                            HEALTH_PILL[health] || HEALTH_PILL['On track']
                          }`}
                        >
                          {health}
                        </span>
                      </div>

                      {/* Tasks done progress */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-gray-500">
                          <span>Tasks done</span>
                          <span className="font-medium text-gray-700">
                            {stats.totalTasks > 0
                              ? `${stats.completedCount}/${stats.totalTasks} (${stats.completionPct}%)`
                              : '—'}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gray-900 rounded-full transition-all"
                            style={{ width: `${stats.completionPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Open / Overdue / Owner 3-col strip */}
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <div>
                          <p className="text-[11px] text-gray-500">Open</p>
                          <p className="text-lg font-bold text-gray-900">{stats.openCount}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-gray-500">Overdue</p>
                          <p className={`text-lg font-bold ${stats.overdueCount > 0 ? 'text-rose-600' : 'text-gray-900'}`}>
                            {stats.overdueCount}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] text-gray-500">Owner</p>
                          <p className="text-sm font-bold text-gray-900 truncate mt-0.5">{ownerLabel}</p>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2 text-xs text-gray-500">
                      <span className="truncate">
                        Next meeting:{' '}
                        <strong className="text-gray-800 font-semibold">
                          {client.nextMeeting ? formatDateTime(client.nextMeeting.startAt) : 'Not scheduled'}
                        </strong>
                      </span>
                      {(client.assignedTeam?.length || 0) > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-gray-500 shrink-0">
                          <Users size={12} /> {client.assignedTeam!.length}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* MODAL: Add / Edit Client */}
      {showClientModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <h2 className="text-lg font-bold text-gray-900 mb-4">{editingClient ? 'Edit Client' : 'Add New Client'}</h2>
            {clientError && <div className="bg-red-50 text-red-700 text-xs p-3 rounded-lg mb-4">{clientError}</div>}
            <form onSubmit={handleSaveClient} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Brand / Company Name *</label>
                  <input
                    required
                    value={clientForm.companyName}
                    onChange={(e) => setClientForm({ ...clientForm, companyName: e.target.value })}
                    placeholder="e.g. Advait Share Market Academy"
                    className="input-field text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Primary Contact Name *</label>
                  <input
                    required
                    value={clientForm.name}
                    onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })}
                    placeholder="e.g. Satish Bobade"
                    className="input-field text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={clientForm.email}
                    onChange={(e) => setClientForm({ ...clientForm, email: e.target.value })}
                    className="input-field text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Phone</label>
                  <input
                    value={clientForm.phone}
                    onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })}
                    className="input-field text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Services / Industry</label>
                  <input
                    value={clientForm.industry}
                    onChange={(e) => setClientForm({ ...clientForm, industry: e.target.value })}
                    placeholder="Website · Digital marketing"
                    className="input-field text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Status</label>
                  <select
                    value={clientForm.status}
                    onChange={(e) => setClientForm({ ...clientForm, status: e.target.value })}
                    className="input-field text-sm"
                  >
                    <option value="Active">Active (On track)</option>
                    <option value="At-Risk">At-Risk</option>
                    <option value="Paused">Paused</option>
                    <option value="Churned">Churned</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Account Owner / Manager</label>
                <select
                  value={clientForm.accountManagerId}
                  onChange={(e) => setClientForm({ ...clientForm, accountManagerId: e.target.value })}
                  className="input-field text-sm"
                >
                  <option value="">Unassigned</option>
                  {allUsers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.designation || m.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowClientModal(false)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-full">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 text-sm font-semibold rounded-full bg-[#111111] text-white hover:bg-gray-800">
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Schedule Meeting (Matches Image 4) */}
      {showMeetingModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <h2 className="text-lg font-bold text-gray-900 mb-4">Schedule meeting</h2>
            {meetingError && <div className="bg-red-50 text-red-700 text-xs p-3 rounded-lg mb-4">{meetingError}</div>}
            <form onSubmit={handleSaveMeeting} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Meeting title *</label>
                <input
                  required
                  value={meetingForm.title}
                  onChange={(e) => setMeetingForm({ ...meetingForm, title: e.target.value })}
                  placeholder="e.g. Website design review"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Client / project</label>
                <select
                  value={meetingForm.clientId}
                  onChange={(e) => setMeetingForm({ ...meetingForm, clientId: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                >
                  <option value="">General / Internal</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName || c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Date *</label>
                  <input
                    required
                    type="date"
                    value={meetingForm.date}
                    onChange={(e) => setMeetingForm({ ...meetingForm, date: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Time *</label>
                  <input
                    required
                    type="time"
                    value={meetingForm.time}
                    onChange={(e) => setMeetingForm({ ...meetingForm, time: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Platform</label>
                  <select
                    value={meetingForm.platform}
                    onChange={(e) => setMeetingForm({ ...meetingForm, platform: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    <option value="Google Meet">Google Meet</option>
                    <option value="Zoom">Zoom</option>
                    <option value="Microsoft Teams">Microsoft Teams</option>
                    <option value="In-Person">In-Person</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Duration (min)</label>
                  <input
                    type="number"
                    min={5}
                    value={meetingForm.durationMinutes}
                    onChange={(e) => setMeetingForm({ ...meetingForm, durationMinutes: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Meeting link</label>
                <input
                  value={meetingForm.locationLink}
                  onChange={(e) => setMeetingForm({ ...meetingForm, locationLink: e.target.value })}
                  placeholder="https://meet.google.com/..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
                <p className="text-[11px] text-gray-400 mt-1">Paste the Meet/Zoom link. Leave empty for in-person.</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Location (in person)</label>
                <input
                  value={meetingForm.inPersonLocation}
                  onChange={(e) => setMeetingForm({ ...meetingForm, inPersonLocation: e.target.value })}
                  placeholder="2 Wardha Road, Nagpur"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Attendees (Team)</label>
                <div className="max-h-28 overflow-y-auto border border-gray-200 rounded-lg p-2 flex flex-wrap gap-1.5">
                  {allUsers.map((u) => {
                    const checked = meetingForm.attendeeIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() =>
                          setMeetingForm((prev) => ({
                            ...prev,
                            attendeeIds: checked
                              ? prev.attendeeIds.filter((id) => id !== u.id)
                              : [...prev.attendeeIds, u.id],
                          }))
                        }
                        className={`px-2.5 py-1 rounded-full text-xs border transition ${
                          checked
                            ? 'bg-gray-900 text-white border-gray-900'
                            : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {u.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Invite emails</label>
                <input
                  value={meetingForm.inviteEmails}
                  onChange={(e) => setMeetingForm({ ...meetingForm, inviteEmails: e.target.value })}
                  placeholder="client@company.com, team@bizleap.in"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Agenda</label>
                <textarea
                  rows={2}
                  value={meetingForm.agenda}
                  onChange={(e) => setMeetingForm({ ...meetingForm, agenda: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={meetingForm.repeatWeekly}
                  onChange={(e) => setMeetingForm({ ...meetingForm, repeatWeekly: e.target.checked })}
                />
                Repeats weekly
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
                <div className="flex items-center gap-3 text-[11px]">
                  <a
                    href="https://meet.google.com/new"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-600 hover:underline inline-flex items-center gap-1"
                  >
                    Create a Google Meet <ExternalLink size={10} />
                  </a>
                  <a
                    href="https://zoom.us/schedule"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-600 hover:underline inline-flex items-center gap-1"
                  >
                    Schedule on Zoom <ExternalLink size={10} />
                  </a>
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setShowMeetingModal(false)}
                    className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-full"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={meetingSaving}
                    className="px-5 py-2 text-sm font-semibold rounded-full bg-[#111111] text-white hover:bg-gray-800 disabled:opacity-50"
                  >
                    {meetingSaving ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Start Social Media Onboarding (Matches Image 5) */}
      {showOnboardingModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h2 className="text-lg font-bold text-gray-900">Start social media onboarding</h2>
            {onboardingError && <div className="bg-red-50 text-red-700 text-xs p-3 rounded-lg">{onboardingError}</div>}
            <form onSubmit={handleSaveOnboarding} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Client *</label>
                <select
                  required
                  value={onboardingForm.clientId}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, clientId: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-800 rounded-xl text-sm bg-white"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName || c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Social media manager *</label>
                <select
                  required
                  value={onboardingForm.socialMediaManagerId}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, socialMediaManagerId: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white"
                >
                  <option value="">Select...</option>
                  {smmOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} {u.designation ? `(${u.designation})` : `(${u.role})`}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Deadline</label>
                <select
                  value={onboardingForm.deadlineHours}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, deadlineHours: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white"
                >
                  <option value="24">24 hours</option>
                  <option value="48">48 hours</option>
                  <option value="72">72 hours</option>
                  <option value="168">7 days</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Notes / Deliverables (optional)</label>
                <textarea
                  rows={2}
                  value={onboardingForm.notes}
                  onChange={(e) => setOnboardingForm({ ...onboardingForm, notes: e.target.value })}
                  placeholder="Account access, brand guidelines, kickoff checklist..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowOnboardingModal(false)}
                  className="px-4 py-2 text-sm text-gray-700 border border-gray-300 hover:bg-gray-50 rounded-full font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={onboardingSaving}
                  className="px-5 py-2 text-sm font-semibold rounded-full bg-[#111111] text-white hover:bg-gray-800 disabled:opacity-50"
                >
                  {onboardingSaving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: New Brand Task (attached to selectedClient) */}
      {showTaskModal && selectedClient && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <h2 className="text-lg font-bold text-gray-900 mb-1">
              New task for {selectedClient.companyName || selectedClient.name}
            </h2>
            <p className="text-xs text-gray-500 mb-4">
              Attached directly to this client&apos;s brand so the assignee &amp; client both track its progress.
            </p>
            {taskError && <div className="bg-red-50 text-red-700 text-xs p-3 rounded-lg mb-4">{taskError}</div>}
            <form onSubmit={handleCreateBrandTask} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Task Name *</label>
                <input
                  required
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  placeholder="e.g. Monthly ad creative set"
                  className="input-field text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Task Details / Key Points</label>
                <textarea
                  rows={2}
                  value={taskForm.description}
                  onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                  placeholder="Key requirements or deliverables..."
                  className="input-field text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Department *</label>
                  <select
                    required
                    value={taskForm.departmentId}
                    onChange={(e) => setTaskForm({ ...taskForm, departmentId: e.target.value })}
                    className="input-field text-sm"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Assign To Employee</label>
                  <select
                    value={taskForm.assignedToId}
                    onChange={(e) => setTaskForm({ ...taskForm, assignedToId: e.target.value })}
                    className="input-field text-sm"
                  >
                    <option value="">Unassigned</option>
                    {allUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} {u.designation ? `(${u.designation})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Project (optional)</label>
                  <select
                    value={taskForm.projectId}
                    onChange={(e) => setTaskForm({ ...taskForm, projectId: e.target.value })}
                    className="input-field text-sm"
                  >
                    <option value="">Brand-wide</option>
                    {selectedClient.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Priority</label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    className="input-field text-sm"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Due Date &amp; Time *</label>
                <input
                  required
                  type="datetime-local"
                  value={taskForm.deadline}
                  onChange={(e) => setTaskForm({ ...taskForm, deadline: e.target.value })}
                  className="input-field text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={taskForm.clientVisible}
                  onChange={(e) => setTaskForm({ ...taskForm, clientVisible: e.target.checked })}
                />
                Visible in Client Portal
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowTaskModal(false)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-full">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={taskSaving}
                  className="px-5 py-2 text-sm font-semibold rounded-full bg-[#111111] text-white hover:bg-gray-800 disabled:opacity-50"
                >
                  {taskSaving ? 'Creating...' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Add Contact */}
      {contactClientId && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6">
            <h2 className="text-lg font-bold mb-4">Add Point of Contact</h2>
            <form onSubmit={handleAddContact} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Name *</label>
                <input required value={contactForm.name} onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} className="input-field text-sm" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Email</label>
                  <input type="email" value={contactForm.email} onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })} className="input-field text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Phone</label>
                  <input value={contactForm.phone} onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })} className="input-field text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Designation</label>
                <input value={contactForm.designation} onChange={(e) => setContactForm({ ...contactForm, designation: e.target.value })} className="input-field text-sm" />
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={contactForm.isPrimary} onChange={(e) => setContactForm({ ...contactForm, isPrimary: e.target.checked })} />
                Primary Contact
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setContactClientId(null)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-full">Cancel</button>
                <button type="submit" className="px-5 py-2 text-sm font-semibold rounded-full bg-[#111111] text-white hover:bg-gray-800">Add Contact</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Add Project */}
      {projectClientId && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6">
            <h2 className="text-lg font-bold mb-4">Add Project</h2>
            <form onSubmit={handleCreateProject} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Project Name *</label>
                <input required value={projectForm.name} onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })} className="input-field text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Description</label>
                <textarea rows={2} value={projectForm.description} onChange={(e) => setProjectForm({ ...projectForm, description: e.target.value })} className="input-field text-sm" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Department</label>
                  <select value={projectForm.departmentId} onChange={(e) => setProjectForm({ ...projectForm, departmentId: e.target.value })} className="input-field text-sm">
                    <option value="">Any Department</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Status</label>
                  <select value={projectForm.status} onChange={(e) => setProjectForm({ ...projectForm, status: e.target.value })} className="input-field text-sm">
                    <option value="Active">Active</option>
                    <option value="On Hold">On Hold</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setProjectClientId(null)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-full">Cancel</button>
                <button type="submit" className="px-5 py-2 text-sm font-semibold rounded-full bg-[#111111] text-white hover:bg-gray-800">Create Project</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Grant Client Portal Access */}
      {memberClientId && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Grant Client Portal Access</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Create direct client portal credentials (username &amp; password) or link an existing login.
              </p>
            </div>

            <div className="grid grid-cols-2 rounded-xl border border-gray-200 bg-gray-50 p-1 gap-1">
              <button
                type="button"
                onClick={() => {
                  setMemberError('');
                  setMemberForm((prev) => ({ ...prev, mode: 'create' }));
                }}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition ${
                  memberForm.mode === 'create'
                    ? 'bg-white text-gray-900 shadow-2xs border border-gray-200/80'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Create Credentials
              </button>
              <button
                type="button"
                onClick={() => {
                  setMemberError('');
                  setMemberForm((prev) => ({ ...prev, mode: 'existing' }));
                }}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition ${
                  memberForm.mode === 'existing'
                    ? 'bg-white text-gray-900 shadow-2xs border border-gray-200/80'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Link Existing User
              </button>
            </div>

            {memberError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-lg">
                {memberError}
              </div>
            )}

            <form onSubmit={handleGrantMembership} className="space-y-3">
              {memberForm.mode === 'create' ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Username *</label>
                    <input
                      required
                      value={memberForm.username}
                      onChange={(e) => setMemberForm({ ...memberForm, username: e.target.value })}
                      placeholder="e.g. advait.academy"
                      className="input-field text-sm font-mono"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-gray-700">Password *</label>
                      <button
                        type="button"
                        onClick={generateClientPassword}
                        className="text-[11px] font-semibold text-indigo-600 hover:underline"
                      >
                        Generate strong password
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        required
                        type={showMemberPassword ? 'text' : 'password'}
                        minLength={6}
                        value={memberForm.password}
                        onChange={(e) => setMemberForm({ ...memberForm, password: e.target.value })}
                        placeholder="Min 6 characters"
                        className="input-field text-sm pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowMemberPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                        aria-label={showMemberPassword ? 'Hide password' : 'Show password'}
                      >
                        {showMemberPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Client Name</label>
                      <input
                        value={memberForm.name}
                        onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                        placeholder="Contact name"
                        className="input-field text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Email (optional)</label>
                      <input
                        type="email"
                        value={memberForm.email}
                        onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                        placeholder="client@brand.com"
                        className="input-field text-sm"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">User *</label>
                  <select
                    required
                    value={memberForm.userId}
                    onChange={(e) => setMemberForm({ ...memberForm, userId: e.target.value })}
                    className="input-field text-sm"
                  >
                    <option value="">Select user...</option>
                    {portalUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Workspace Role</label>
                <select
                  value={memberForm.role}
                  onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}
                  className="input-field text-sm"
                >
                  <option value="Owner">Owner</option>
                  <option value="Member">Member</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMemberClientId(null)}
                  className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-full"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={memberSaving}
                  className="px-5 py-2 text-sm font-semibold rounded-full bg-[#111111] text-white hover:bg-gray-800 disabled:opacity-50"
                >
                  {memberSaving ? 'Saving...' : memberForm.mode === 'create' ? 'Create & Grant Access' : 'Grant Access'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
