import { useEffect, useState, type FormEvent } from 'react';
import { meetingService } from '../services/meetingService';
import { userService } from '../services/userService';
import api from '../services/api';
import { normalizeRole } from '../utils/roles';
import { Calendar, Clock, MapPin, Plus, X, Users, AlertCircle, CheckCircle2, ExternalLink } from 'lucide-react';

const getClickableMeetingUrl = (raw?: string | null): string | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/.*)?$/i.test(trimmed)
    ? `https://${trimmed}`
    : null;
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
};

export default function Meetings() {
  const user = JSON.parse(sessionStorage.getItem('user') || '{}');
  const role = normalizeRole(user.role || '');
  const canManage = ['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead'].includes(role);

  const [meetings, setMeetings] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [clients, setClients] = useState<Array<{ id: number; name: string; companyName?: string }>>([]);
  const [selected, setSelected] = useState<any>(null);
  const [view, setView] = useState<'all' | 'today' | 'next7'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [minutes, setMinutes] = useState('');
  const [actionTitle, setActionTitle] = useState('');
  const [actionAssignee, setActionAssignee] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    agenda: '',
    startAt: '',
    durationMinutes: 30,
    locationLink: '',
    clientId: '',
    repeatWeekly: false,
    attendeeIds: [] as number[]
  });

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await meetingService.getMeetings(view === 'all' ? undefined : view);
      setMeetings(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to load meetings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [view]);

  useEffect(() => {
    userService.getAssignableUsers().then(data => setUsers(Array.isArray(data) ? data : [])).catch(console.error);
    api.get('/clients/options').then(res => setClients(Array.isArray(res.data) ? res.data : [])).catch(console.error);
  }, []);

  const toggleAttendee = (id: number) => {
    setForm(prev => ({
      ...prev,
      attendeeIds: prev.attendeeIds.includes(id)
        ? prev.attendeeIds.filter(a => a !== id)
        : [...prev.attendeeIds, id]
    }));
  };

  const createMeeting = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await meetingService.createMeeting({
        ...form,
        startAt: new Date(form.startAt).toISOString(),
        clientId: form.clientId ? Number(form.clientId) : null
      });
      setShowCreate(false);
      setForm({
        title: '',
        description: '',
        agenda: '',
        startAt: '',
        durationMinutes: 30,
        locationLink: '',
        clientId: '',
        repeatWeekly: false,
        attendeeIds: []
      });
      await load();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to create meeting.');
    } finally {
      setSubmitting(false);
    }
  };

  const openMeeting = async (meeting: any) => {
    setError('');
    try {
      setSelected(await meetingService.getMeeting(meeting.id));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to load meeting details.');
    }
  };

  const updateStatus = async (status: string) => {
    if (!selected) return;
    setError('');
    try {
      const updated = await meetingService.updateMeeting(selected.id, { status });
      setSelected(updated);
      await load();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to update meeting status.');
    }
  };

  const saveMinutes = async () => {
    if (!selected || !minutes.trim()) return;
    setError('');
    try {
      await meetingService.saveMinutes(selected.id, minutes);
      setMinutes('');
      setSelected(await meetingService.getMeeting(selected.id));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to save meeting minutes.');
    }
  };

  const addAction = async () => {
    if (!selected || !actionTitle.trim()) return;
    setError('');
    try {
      await meetingService.addActionItem(selected.id, {
        title: actionTitle,
        assigneeId: actionAssignee ? Number(actionAssignee) : null
      });
      setActionTitle('');
      setActionAssignee('');
      setSelected(await meetingService.getMeeting(selected.id));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to add action item.');
    }
  };

  const convertAction = async (itemId: number) => {
    if (!selected) return;
    setError('');
    try {
      await meetingService.convertActionItem(selected.id, itemId);
      setSelected(await meetingService.getMeeting(selected.id));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to convert action item to task.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Meetings</h1>
          <p className="text-gray-500 text-sm">
            {canManage
              ? 'Schedule meetings, record minutes, and convert action items to tasks.'
              : 'View your upcoming meetings, schedules, and meeting notes.'}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => { setError(''); setShowCreate(true); }}
            className="w-full sm:w-auto justify-center flex items-center gap-2 px-4 py-2 bg-black text-white rounded-lg hover:bg-gray-800 transition text-sm font-medium"
          >
            <Plus size={16} />
            New Meeting
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-3 sm:flex gap-2 w-full sm:w-auto">
        {(['all', 'today', 'next7'] as const).map(item => (
          <button
            key={item}
            type="button"
            onClick={() => setView(item)}
            className={`h-10 sm:h-auto inline-flex items-center justify-center px-2.5 sm:px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap ${view === item ? 'bg-indigo-600 text-white' : 'bg-white border text-gray-700 hover:bg-gray-50'}`}
          >
            {item === 'all' ? 'All' : item === 'today' ? 'Today' : 'Next 7 Days'}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-8 text-center text-gray-500 bg-white rounded-xl border">Loading meetings...</div>
      ) : meetings.length === 0 ? (
        <div className="p-8 text-center text-gray-500 bg-white rounded-xl border">
          No meetings scheduled for this view.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {meetings.map(meeting => {
            const meetingUrl = getClickableMeetingUrl(meeting.locationLink);
            return (
            <div
              key={meeting.id}
              role="button"
              tabIndex={0}
              onClick={() => openMeeting(meeting)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openMeeting(meeting);
                }
              }}
              className="cursor-pointer text-left bg-white p-5 rounded-xl border border-gray-100 hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-bold text-gray-900">{meeting.title}</h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    meeting.status === 'Completed'
                      ? 'bg-green-100 text-green-700'
                      : meeting.status === 'Cancelled'
                      ? 'bg-red-100 text-red-700'
                      : 'bg-indigo-100 text-indigo-700'
                  }`}
                >
                  {meeting.status}
                </span>
              </div>
              {meeting.client && (
                <p className="text-xs text-indigo-600 font-medium mt-1">Client: {meeting.client.name}</p>
              )}
              <div className="mt-3 space-y-1 text-sm text-gray-600">
                <p className="flex items-center gap-2"><Calendar size={15} />{new Date(meeting.startAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
                <p className="flex items-center gap-2"><Clock size={15} />{meeting.durationMinutes} minutes</p>
                {meeting.locationLink && (
                  <p className="flex items-center gap-2 min-w-0">
                    <MapPin size={15} className="shrink-0" />
                    {meetingUrl ? (
                      <a
                        href={meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()}
                        className="text-indigo-600 hover:text-indigo-800 hover:underline truncate inline-flex items-center gap-1 min-w-0"
                      >
                        <span className="truncate">{meeting.locationLink}</span>
                        <ExternalLink size={12} className="shrink-0" />
                      </a>
                    ) : (
                      <span className="truncate">{meeting.locationLink}</span>
                    )}
                  </p>
                )}
                <p className="flex items-center gap-2"><Users size={15} />{meeting.attendees?.length || 0} attendee(s)</p>
              </div>
            </div>
            );
          })}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex justify-between items-center p-6 border-b border-gray-100 shrink-0">
              <h2 className="text-lg font-bold text-gray-900">New Meeting</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={createMeeting} className="p-6 space-y-3 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Title *</label>
                <input
                  required
                  placeholder="Meeting title"
                  className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                  value={form.title}
                  onChange={e => setForm({ ...form, title: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Client (Optional)</label>
                <select
                  className="w-full border border-gray-300 p-2 rounded-lg text-sm bg-white"
                  value={form.clientId}
                  onChange={e => setForm({ ...form, clientId: e.target.value })}
                >
                  <option value="">Internal / No Client</option>
                  {clients.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}{c.companyName ? ` (${c.companyName})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Description</label>
                <textarea
                  placeholder="Description"
                  rows={2}
                  className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Agenda</label>
                <textarea
                  placeholder="Agenda"
                  rows={2}
                  className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                  value={form.agenda}
                  onChange={e => setForm({ ...form, agenda: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Date & Time *</label>
                  <input
                    required
                    type="datetime-local"
                    className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                    value={form.startAt}
                    onChange={e => setForm({ ...form, startAt: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Duration (minutes)</label>
                  <input
                    type="number"
                    min="5"
                    className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                    value={form.durationMinutes}
                    onChange={e => setForm({ ...form, durationMinutes: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Meeting Link or Location</label>
                <input
                  placeholder="https://meet.google.com/... or Conference Room"
                  className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                  value={form.locationLink}
                  onChange={e => setForm({ ...form, locationLink: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  Attendees ({form.attendeeIds.length} selected)
                </label>
                <div className="border border-gray-300 rounded-lg max-h-36 overflow-y-auto divide-y divide-gray-100">
                  {users.length === 0 ? (
                    <p className="p-2 text-xs text-gray-500">No team members available.</p>
                  ) : (
                    users.map(u => (
                      <label key={u.id} className="flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-gray-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.attendeeIds.includes(u.id)}
                          onChange={() => toggleAttendee(u.id)}
                        />
                        <span>{u.name}</span>
                        <span className="text-xs text-gray-400">({u.role})</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700 pt-1">
                <input
                  type="checkbox"
                  checked={form.repeatWeekly}
                  onChange={e => setForm({ ...form, repeatWeekly: e.target.checked })}
                />
                Weekly repeat
              </label>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {submitting ? 'Creating...' : 'Create Meeting'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-40 bg-black/40 flex justify-end">
          <div className="w-full max-w-xl bg-white p-6 overflow-y-auto space-y-6">
            <div className="flex justify-between items-start gap-3">
              <div>
                <h2 className="text-xl font-bold text-gray-900">{selected.title}</h2>
                <p className="text-xs text-gray-500 mt-1">
                  {new Date(selected.startAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} · {selected.durationMinutes} min
                </p>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            {canManage && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-medium text-gray-500">Status:</span>
                {['Scheduled', 'Completed', 'Cancelled'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => updateStatus(st)}
                    className={`px-2.5 py-1 rounded text-xs font-medium ${
                      selected.status === st
                        ? 'bg-indigo-600 text-white'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}

            {selected.description && (
              <p className="text-sm text-gray-700"><strong>Description:</strong> {selected.description}</p>
            )}
            {selected.agenda && (
              <p className="text-sm text-gray-700"><strong>Agenda:</strong> {selected.agenda}</p>
            )}
            {selected.locationLink && (() => {
              const meetingUrl = getClickableMeetingUrl(selected.locationLink);
              return (
                <p className="text-sm text-gray-700 break-words">
                  <strong>Location / Link:</strong>{' '}
                  {meetingUrl ? (
                    <a
                      href={meetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-600 hover:text-indigo-800 underline inline-flex items-center gap-1 break-all"
                    >
                      <span>{selected.locationLink}</span>
                      <ExternalLink size={13} className="shrink-0" />
                    </a>
                  ) : (
                    selected.locationLink
                  )}
                </p>
              );
            })()}

            <div>
              <h3 className="font-bold text-sm text-gray-900 mb-2">Attendees</h3>
              <div className="flex flex-wrap gap-2">
                {selected.attendees?.length ? (
                  selected.attendees.map((a: any) => (
                    <span key={a.id} className="px-2.5 py-1 rounded-full bg-gray-100 text-xs text-gray-700">
                      {a.user?.name || `User #${a.userId}`}
                    </span>
                  ))
                ) : (
                  <p className="text-xs text-gray-500">No attendees added.</p>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="font-bold text-gray-900">Minutes</h3>
              {canManage && (
                <>
                  <textarea
                    className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                    placeholder="Record meeting minutes"
                    value={minutes}
                    onChange={e => setMinutes(e.target.value)}
                  />
                  <button type="button" onClick={saveMinutes} className="px-3 py-2 bg-black text-white rounded-lg text-sm">
                    Save Minutes
                  </button>
                </>
              )}
              {selected.minutes?.length ? (
                selected.minutes.map((minute: any) => (
                  <div key={minute.id} className="p-3 bg-gray-50 rounded-lg text-sm">
                    <p>{minute.content}</p>
                    <p className="text-xs text-gray-400 mt-1">
                      {minute.recordedBy?.name || 'Organizer'} · {new Date(minute.createdAt).toLocaleString('en-IN')}
                    </p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-gray-500">No minutes recorded yet.</p>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="font-bold text-gray-900">Action Items</h3>
              {canManage && (
                <div className="flex flex-wrap gap-2">
                  <input
                    className="border border-gray-300 p-2 rounded-lg flex-1 min-w-[160px] text-sm"
                    placeholder="Action item"
                    value={actionTitle}
                    onChange={e => setActionTitle(e.target.value)}
                  />
                  <select
                    className="border border-gray-300 p-2 rounded-lg text-sm bg-white"
                    value={actionAssignee}
                    onChange={e => setActionAssignee(e.target.value)}
                  >
                    <option value="">Assignee</option>
                    {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                  <button type="button" onClick={addAction} className="px-3 py-2 bg-indigo-600 text-white rounded-lg text-sm">
                    Add
                  </button>
                </div>
              )}
              {selected.actionItems?.length ? (
                selected.actionItems.map((item: any) => (
                  <div key={item.id} className="flex justify-between items-center p-3 border rounded-lg text-sm">
                    <div>
                      <p className="font-medium text-gray-900">{item.title}</p>
                      {item.assignee && <p className="text-xs text-gray-500">Assignee: {item.assignee.name}</p>}
                      {item.task && (
                        <p className="text-xs text-green-600 flex items-center gap-1 mt-1">
                          <CheckCircle2 size={12} /> Task #{item.task.id}: {item.task.status}
                        </p>
                      )}
                    </div>
                    {canManage && !item.task && (
                      <button type="button" onClick={() => convertAction(item.id)} className="text-xs font-medium text-indigo-600 hover:underline">
                        Convert to task
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-xs text-gray-500">No action items yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
