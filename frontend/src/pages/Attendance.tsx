import { useEffect, useState } from 'react';
import { Clock, LogIn, LogOut, CheckCircle2, AlertCircle } from 'lucide-react';
import { attendanceService } from '../services/attendanceService';
import { normalizeRole } from '../utils/roles';

const toIstDateKey = (value: string | Date) =>
  new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const formatIstTime = (value?: string | null) => {
  if (!value) return '—';
  return new Date(value).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export default function Attendance() {
  const [records, setRecords] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [leaveForm, setLeaveForm] = useState({ startDate: '', endDate: '', leaveType: 'Casual', reason: '' });
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'in' | 'out' | 'leave' | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const currentUser = JSON.parse(sessionStorage.getItem('user') || '{}');
  const normalizedRole = normalizeRole(currentUser.role || '');
  const privileged = ['SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead'].includes(normalizedRole);

  const load = async () => {
    try {
      setLoading(true);
      const [attData, leaveData] = await Promise.all([
        attendanceService.getAttendance(),
        attendanceService.getLeave(),
      ]);
      setRecords(Array.isArray(attData) ? attData : []);
      setLeaves(Array.isArray(leaveData) ? leaveData : []);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Failed to load attendance data.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const todayKey = toIstDateKey(new Date());
  const myTodayRecord = records.find(
    r => (r.userId === currentUser.id || r.user?.id === currentUser.id) && toIstDateKey(r.workDate) === todayKey
  );
  const hasOpenShift = Boolean(
    myTodayRecord?.checkInAt && !myTodayRecord?.checkOutAt
  ) || records.some(
    r => (r.userId === currentUser.id || r.user?.id === currentUser.id) && r.checkInAt && !r.checkOutAt &&
      (Date.now() - new Date(r.checkInAt).getTime()) < 24 * 60 * 60 * 1000
  );

  const handleCheckIn = async () => {
    setMessage(null);
    setBusyAction('in');
    try {
      await attendanceService.checkIn();
      setMessage({ type: 'success', text: 'Checked in successfully.' });
      await load();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Unable to check in.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckOut = async () => {
    setMessage(null);
    setBusyAction('out');
    try {
      await attendanceService.checkOut();
      setMessage({ type: 'success', text: 'Checked out successfully.' });
      await load();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Unable to check out.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestLeave = async () => {
    setMessage(null);
    if (!leaveForm.startDate || !leaveForm.endDate) {
      setMessage({ type: 'error', text: 'Please select both start and end dates for your leave request.' });
      return;
    }
    setBusyAction('leave');
    try {
      await attendanceService.requestLeave(leaveForm);
      setLeaveForm({ startDate: '', endDate: '', leaveType: 'Casual', reason: '' });
      setMessage({ type: 'success', text: 'Leave request submitted.' });
      await load();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Unable to submit leave request.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleLeaveDecision = async (id: number, status: 'Approved' | 'Rejected') => {
    setMessage(null);
    try {
      await attendanceService.decideLeave(id, status);
      setMessage({ type: 'success', text: `Leave request ${status.toLowerCase()}.` });
      await load();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Failed to update leave request.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Attendance & Leave</h1>
          <p className="text-gray-500 text-sm">Check-in, check-out and leave approvals (IST).</p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={busyAction !== null || Boolean(myTodayRecord?.checkInAt)}
            onClick={handleCheckIn}
            className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg font-medium text-sm transition"
          >
            <LogIn size={16} />
            {busyAction === 'in' ? 'Checking In...' : myTodayRecord?.checkInAt ? `Checked In (${formatIstTime(myTodayRecord.checkInAt)})` : 'Check In'}
          </button>
          <button
            type="button"
            disabled={busyAction !== null || Boolean(myTodayRecord?.checkOutAt)}
            onClick={handleCheckOut}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition ${
              hasOpenShift
                ? 'bg-gray-900 hover:bg-gray-800 text-white'
                : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
            } disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <LogOut size={16} />
            {busyAction === 'out'
              ? 'Checking Out...'
              : myTodayRecord?.checkOutAt
              ? `Checked Out (${formatIstTime(myTodayRecord.checkOutAt)})`
              : 'Check Out'}
          </button>
        </div>
      </div>

      {message && (
        <div
          role="alert"
          className={`flex items-center gap-2 p-3 rounded-lg border text-sm ${
            message.type === 'success'
              ? 'bg-green-50 border-green-200 text-green-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {message.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{message.text}</span>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-gray-900 flex items-center gap-2">
              <Clock size={18} className="text-indigo-600" />
              Attendance Log
            </h2>
            <span className="text-xs text-gray-500">{records.length} record(s)</span>
          </div>
          {loading ? (
            <p className="text-sm text-gray-500 py-4">Loading attendance...</p>
          ) : records.length === 0 ? (
            <p className="text-sm text-gray-500 py-4">No attendance records yet.</p>
          ) : (
            <div className="divide-y divide-gray-100 max-h-[420px] overflow-y-auto">
              {records.map(r => (
                <div key={r.id} className="py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium text-gray-900">{r.user?.name || 'You'}</p>
                    <p className="text-xs text-gray-500">
                      {new Date(r.workDate).toLocaleDateString('en-IN')} · In: {formatIstTime(r.checkInAt)} · Out: {formatIstTime(r.checkOutAt)}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                      r.status === 'Present'
                        ? 'bg-green-100 text-green-700'
                        : r.status === 'Late'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm space-y-3">
          <h2 className="font-bold text-gray-900">Leave Requests</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Start Date</label>
              <input
                type="date"
                className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                value={leaveForm.startDate}
                onChange={e => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">End Date</label>
              <input
                type="date"
                className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                value={leaveForm.endDate}
                onChange={e => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              className="border border-gray-300 p-2 rounded-lg text-sm bg-white"
              value={leaveForm.leaveType}
              onChange={e => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}
            >
              <option value="Casual">Casual Leave</option>
              <option value="Sick">Sick Leave</option>
              <option value="Earned">Earned Leave</option>
              <option value="Unpaid">Unpaid Leave</option>
            </select>
            <input
              placeholder="Reason"
              className="sm:col-span-2 border border-gray-300 p-2 rounded-lg text-sm"
              value={leaveForm.reason}
              onChange={e => setLeaveForm({ ...leaveForm, reason: e.target.value })}
            />
          </div>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleRequestLeave}
            className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium"
          >
            {busyAction === 'leave' ? 'Submitting...' : 'Request Leave'}
          </button>

          <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto pt-2">
            {leaves.length === 0 ? (
              <p className="text-sm text-gray-500 py-2">No leave requests.</p>
            ) : (
              leaves.map(l => (
                <div key={l.id} className="py-2.5 text-sm flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-gray-900">
                      {l.user?.name || 'Employee'}: {l.leaveType}
                    </p>
                    <p className="text-xs text-gray-500">
                      {new Date(l.startDate).toLocaleDateString('en-IN')} – {new Date(l.endDate).toLocaleDateString('en-IN')}
                      {l.reason ? ` · ${l.reason}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        l.status === 'Approved'
                          ? 'bg-green-100 text-green-700'
                          : l.status === 'Rejected'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-yellow-100 text-yellow-800'
                      }`}
                    >
                      {l.status}
                    </span>
                    {privileged && l.status === 'Pending' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleLeaveDecision(l.id, 'Approved')}
                          className="text-xs font-medium text-green-600 hover:underline"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLeaveDecision(l.id, 'Rejected')}
                          className="text-xs font-medium text-red-600 hover:underline"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
