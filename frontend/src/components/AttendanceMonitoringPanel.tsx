import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Clock, ExternalLink, CalendarDays, Download, X, Check, Ban, MapPin } from 'lucide-react';
import { attendanceService } from '../services/attendanceService';

interface AttendanceMonitoringPanelProps {
  attendanceRecords?: any[];
  leaveRequests?: any[];
  onPreviewSelfie?: (selfie: { name: string; url: string }) => void;
}

const getRecordDateKey = (rec: any): string => {
  if (typeof rec?.workDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rec.workDate)) {
    return rec.workDate.slice(0, 10);
  }
  return new Date(rec?.checkInAt || rec?.workDate || Date.now()).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Kolkata',
  });
};

export default function AttendanceMonitoringPanel({
  attendanceRecords: externalAttendance,
  leaveRequests: externalLeaves,
  onPreviewSelfie,
}: AttendanceMonitoringPanelProps) {
  const navigate = useNavigate();
  const currentUser = JSON.parse(sessionStorage.getItem('user') || '{}');
  const canExportCsv = ['SuperAdmin', 'Admin'].includes(currentUser.role || '');
  const canDecideLeave = ['SuperAdmin', 'Admin', 'OperationsManager', 'Manager', 'TeamLead'].includes(currentUser.role || '');
  const [internalAttendance, setInternalAttendance] = useState<any[]>([]);
  const [internalLeaves, setInternalLeaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(externalAttendance === undefined);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [localPreview, setLocalPreview] = useState<{ name: string; url: string } | null>(null);
  const [activeDialog, setActiveDialog] = useState<'checkedIn' | 'checkedOut' | 'pendingLeaves' | null>(null);
  const [decidedLeaveIds, setDecidedLeaveIds] = useState<Record<number, string>>({});
  const [decidingLeaveId, setDecidingLeaveId] = useState<number | null>(null);

  useEffect(() => {
    if (externalAttendance !== undefined && externalLeaves !== undefined) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    Promise.all([
      externalAttendance !== undefined
        ? Promise.resolve(externalAttendance)
        : attendanceService.getAttendance().catch(() => []),
      externalLeaves !== undefined
        ? Promise.resolve(externalLeaves)
        : attendanceService.getLeave().catch(() => []),
    ])
      .then(([att, leaves]) => {
        if (!active) return;
        setInternalAttendance(Array.isArray(att) ? att : []);
        setInternalLeaves(Array.isArray(leaves) ? leaves : []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [externalAttendance, externalLeaves]);

  useEffect(() => {
    if (externalLeaves !== undefined) {
      setDecidedLeaveIds({});
    }
  }, [externalLeaves]);

  const records = externalAttendance ?? internalAttendance;
  const leaves = externalLeaves ?? internalLeaves;

  const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const todayLabel = new Date().toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const todaysAttendance = records.filter(r => getRecordDateKey(r) === todayIst);
  const checkedOutList = todaysAttendance.filter(r => Boolean(r.checkOutAt));
  const checkedOutToday = checkedOutList.length;
  const pendingLeaves = leaves.filter(l => (decidedLeaveIds[l.id] || l.status) === 'Pending');

  const formatIstTime = (dt?: string | null) =>
    dt
      ? new Date(dt).toLocaleTimeString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '—';

  const formatDuration = (inAt?: string | null, outAt?: string | null) => {
    if (!inAt || !outAt) return null;
    const mins = Math.max(0, Math.round((new Date(outAt).getTime() - new Date(inAt).getTime()) / 60000));
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return hrs > 0 ? `${hrs}h ${rem}m` : `${rem}m`;
  };

  const formatDateRange = (start?: string, end?: string) => {
    if (!start) return '—';
    const opts: Intl.DateTimeFormatOptions = {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    };
    const sLabel = new Date(start).toLocaleDateString('en-IN', opts);
    if (!end || start.slice(0, 10) === end.slice(0, 10)) return sLabel;
    return `${sLabel} → ${new Date(end).toLocaleDateString('en-IN', opts)}`;
  };

  const handleLeaveDecision = async (id: number, status: 'Approved' | 'Rejected') => {
    setDecidingLeaveId(id);
    try {
      await attendanceService.decideLeave(id, status);
      setDecidedLeaveIds(prev => ({ ...prev, [id]: status }));
      setInternalLeaves(prev => prev.map(l => (l.id === id ? { ...l, status } : l)));
    } catch (err) {
      console.error('Failed to update leave request', err);
    } finally {
      setDecidingLeaveId(null);
    }
  };

  const openSelfie = (name: string, url: string) => {
    if (onPreviewSelfie) {
      onPreviewSelfie({ name, url });
    } else {
      setLocalPreview({ name, url });
    }
  };

  return (
    <div className="bg-white p-4 sm:p-6 rounded-xl border border-gray-100 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
            <Clock size={20} className="text-indigo-600 shrink-0" /> Attendance Monitoring — {todayLabel} (IST)
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Live daily check-ins, selfies, GPS &amp; router verification across all teams. Resets fresh each day at 12:00 AM IST.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => navigate('/attendance')}
            className="h-10 sm:h-auto justify-center inline-flex items-center px-3 sm:px-3.5 py-2 border border-gray-300 bg-white text-gray-800 rounded-lg text-xs font-semibold hover:bg-gray-50 transition whitespace-nowrap"
          >
            Today&apos;s Log
          </button>
          <button
            type="button"
            onClick={() => navigate('/attendance?view=all')}
            className="h-10 sm:h-auto justify-center inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-black text-white rounded-lg text-xs font-semibold hover:bg-gray-800 transition whitespace-nowrap"
          >
            <CalendarDays size={14} /> View All Records
          </button>
          {canExportCsv && (
            <button
              type="button"
              disabled={exportingCsv}
              onClick={async () => {
                setExportingCsv(true);
                try {
                  await attendanceService.exportAttendanceCsv();
                } finally {
                  setExportingCsv(false);
                }
              }}
              className="col-span-2 sm:col-span-1 h-10 sm:h-auto justify-center inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold transition whitespace-nowrap disabled:opacity-50"
            >
              <Download size={14} /> {exportingCsv ? 'Exporting...' : 'Export CSV'}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setActiveDialog('checkedIn')}
          className="p-3.5 sm:p-4 rounded-lg bg-green-50 border border-green-100 hover:border-green-300 hover:shadow-sm transition text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] sm:text-xs font-medium text-green-700">Checked In Today</p>
            <span className="text-[10px] font-semibold text-green-700/80">View →</span>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-green-900 mt-1">{loading ? '…' : todaysAttendance.length}</p>
        </button>
        <button
          type="button"
          onClick={() => setActiveDialog('checkedOut')}
          className="p-3.5 sm:p-4 rounded-lg bg-blue-50 border border-blue-100 hover:border-blue-300 hover:shadow-sm transition text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] sm:text-xs font-medium text-blue-700">Checked Out Today</p>
            <span className="text-[10px] font-semibold text-blue-700/80">View →</span>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-blue-900 mt-1">{loading ? '…' : checkedOutToday}</p>
        </button>
        <button
          type="button"
          onClick={() => setActiveDialog('pendingLeaves')}
          className="col-span-2 sm:col-span-1 p-3.5 sm:p-4 rounded-lg bg-amber-50 border border-amber-100 hover:border-amber-300 hover:shadow-sm transition text-left cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] sm:text-xs font-medium text-amber-700">Pending Leave Requests</p>
            <span className="text-[10px] font-semibold text-amber-700/80">View →</span>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-amber-900 mt-1">{loading ? '…' : pendingLeaves.length}</p>
        </button>
      </div>

      {loading ? (
        <p className="text-xs text-gray-500 py-2">Loading today&apos;s attendance...</p>
      ) : todaysAttendance.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-200 bg-gray-50/70 p-4 text-xs text-gray-600 flex flex-wrap items-center justify-between gap-2">
          <span>No check-ins recorded yet for today ({todayLabel}).</span>
          <button
            type="button"
            onClick={() => navigate('/attendance?view=all')}
            className="text-indigo-600 font-semibold hover:underline"
          >
            View past date-wise records →
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm min-w-[640px]">
            <thead className="bg-gray-50 text-gray-500 border-b border-gray-100">
              <tr>
                <th className="p-3 font-medium">Selfie</th>
                <th className="p-3 font-medium">Employee</th>
                <th className="p-3 font-medium">Check In / Out</th>
                <th className="p-3 font-medium">Network &amp; DNS / ISP</th>
                <th className="p-3 font-medium">Location</th>
                <th className="p-3 font-medium">Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {todaysAttendance.slice(0, 12).map((rec: any) => (
                <tr key={rec.id}>
                  <td className="p-3">
                    {rec.selfieUrl ? (
                      <button
                        type="button"
                        onClick={() => openSelfie(rec.user?.name || `User #${rec.userId}`, rec.selfieUrl)}
                        className="w-9 h-9 rounded-lg overflow-hidden border border-gray-200 hover:ring-2 hover:ring-indigo-500"
                        title="View selfie"
                      >
                        <img src={rec.selfieUrl} alt="Selfie" className="w-full h-full object-cover" />
                      </button>
                    ) : (
                      <span className="inline-flex w-9 h-9 rounded-lg bg-gray-100 items-center justify-center text-gray-400">
                        <Camera size={14} />
                      </span>
                    )}
                  </td>
                  <td className="p-3">
                    <div className="font-medium text-gray-900">{rec.user?.name || `User #${rec.userId}`}</div>
                    {(rec.user?.designation || rec.user?.role) && (
                      <div className="text-[11px] text-gray-500">
                        {rec.user?.designation || rec.user?.role}
                      </div>
                    )}
                  </td>
                  <td className="p-3 text-gray-600 text-xs whitespace-nowrap">
                    <div>
                      In:{' '}
                      {rec.checkInAt
                        ? new Date(rec.checkInAt).toLocaleTimeString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </div>
                    <div>
                      Out:{' '}
                      {rec.checkOutAt
                        ? new Date(rec.checkOutAt).toLocaleTimeString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </div>
                  </td>
                  <td className="p-3 text-xs text-gray-600">
                    <div>
                      {rec.checkInIsp || '—'} {rec.checkInIp ? `(${rec.checkInIp})` : ''}
                    </div>
                    {rec.checkInHostname && (
                      <div className="text-[10px] text-gray-400 font-mono">{rec.checkInHostname}</div>
                    )}
                  </td>
                  <td className="p-3 text-xs text-gray-600">
                    <div>
                      {rec.checkInLocation || '—'}
                      {rec.checkInAccuracy != null && (
                        <span className="ml-1 text-[10px] text-gray-400">(±{Math.round(rec.checkInAccuracy)}m)</span>
                      )}
                    </div>
                    {rec.checkInLatitude != null && rec.checkInLongitude != null && (
                      <a
                        href={`https://www.google.com/maps?q=${rec.checkInLatitude},${rec.checkInLongitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline font-medium"
                      >
                        View GPS <ExternalLink size={10} />
                      </a>
                    )}
                  </td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        rec.networkStatus?.includes('Verified')
                          ? 'bg-green-100 text-green-700'
                          : rec.networkStatus?.includes('Outside')
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {rec.networkStatus || rec.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeDialog && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveDialog(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-2xl max-h-[82vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-gray-900">
                  {activeDialog === 'checkedIn'
                    ? `Checked In Today (${todaysAttendance.length})`
                    : activeDialog === 'checkedOut'
                    ? `Checked Out Today (${checkedOutList.length})`
                    : `Pending Leave Requests (${pendingLeaves.length})`}
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {activeDialog === 'pendingLeaves'
                    ? 'Awaiting approval across teams'
                    : `${todayLabel} (IST)`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveDialog(null)}
                className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500 transition-colors"
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-2.5">
              {activeDialog === 'pendingLeaves' ? (
                pendingLeaves.length === 0 ? (
                  <p className="text-sm text-gray-500 text-center py-8">No pending leave requests.</p>
                ) : (
                  pendingLeaves.map((leave: any) => (
                    <div
                      key={leave.id}
                      className="p-3.5 rounded-xl border border-amber-100 bg-amber-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-gray-900">
                            {leave.user?.name || `Employee #${leave.userId}`}
                          </span>
                          {(leave.user?.designation || leave.user?.role) && (
                            <span className="text-[11px] text-gray-500">
                              {leave.user?.designation || leave.user?.role}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                            {leave.leaveType || 'Leave'}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-gray-700">
                          {formatDateRange(leave.startDate, leave.endDate)}
                        </p>
                        {leave.reason && (
                          <p className="text-xs text-gray-500 break-words">{leave.reason}</p>
                        )}
                      </div>
                      {canDecideLeave && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={decidingLeaveId === leave.id}
                            onClick={() => handleLeaveDecision(leave.id, 'Approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-green-600 text-white hover:bg-green-700 text-xs font-semibold transition disabled:opacity-50"
                          >
                            <Check size={13} /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={decidingLeaveId === leave.id}
                            onClick={() => handleLeaveDecision(leave.id, 'Rejected')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 text-xs font-semibold transition disabled:opacity-50"
                          >
                            <Ban size={13} /> Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )
              ) : (() => {
                const list = activeDialog === 'checkedIn' ? todaysAttendance : checkedOutList;
                if (list.length === 0) {
                  return (
                    <p className="text-sm text-gray-500 text-center py-8">
                      {activeDialog === 'checkedIn'
                        ? 'No employees have checked in today yet.'
                        : 'No employees have checked out today yet.'}
                    </p>
                  );
                }
                return list.map((rec: any) => {
                  const duration = formatDuration(rec.checkInAt, rec.checkOutAt);
                  return (
                    <div
                      key={rec.id}
                      className="p-3 rounded-xl border border-gray-100 hover:border-gray-200 bg-gray-50/50 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {rec.selfieUrl ? (
                          <button
                            type="button"
                            onClick={() => openSelfie(rec.user?.name || `User #${rec.userId}`, rec.selfieUrl)}
                            className="w-10 h-10 rounded-lg overflow-hidden border border-gray-200 hover:ring-2 hover:ring-indigo-500 shrink-0"
                            title="View selfie"
                          >
                            <img src={rec.selfieUrl} alt="Selfie" className="w-full h-full object-cover" />
                          </button>
                        ) : (
                          <span className="inline-flex w-10 h-10 rounded-lg bg-gray-100 items-center justify-center text-gray-400 shrink-0">
                            <Camera size={15} />
                          </span>
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-semibold text-sm text-gray-900 truncate">
                            {rec.user?.name || `User #${rec.userId}`}
                          </div>
                          {(rec.user?.designation || rec.user?.role) && (
                            <div className="text-[11px] text-gray-500">
                              {rec.user?.designation || rec.user?.role}
                            </div>
                          )}
                          <div className="text-xs text-gray-600 flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5">
                            <span className="inline-flex items-center gap-1">
                              <MapPin size={11} className="text-gray-400 shrink-0" />
                              {rec.checkInLocation || rec.checkInIsp || 'Location not captured'}
                            </span>
                            {rec.checkInLatitude != null && rec.checkInLongitude != null && (
                              <a
                                href={`https://www.google.com/maps?q=${rec.checkInLatitude},${rec.checkInLongitude}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline font-medium"
                              >
                                GPS <ExternalLink size={10} />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <div className="text-xs font-medium text-gray-800 whitespace-nowrap">
                          In: {formatIstTime(rec.checkInAt)}
                        </div>
                        <div className="text-xs text-gray-500 whitespace-nowrap">
                          {rec.checkOutAt
                            ? `Out: ${formatIstTime(rec.checkOutAt)}${duration ? ` (${duration})` : ''}`
                            : 'Still active'}
                        </div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            rec.networkStatus?.includes('Verified')
                              ? 'bg-green-100 text-green-700'
                              : rec.networkStatus?.includes('Outside')
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {rec.networkStatus || rec.status || 'Present'}
                        </span>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

            <div className="px-5 py-3 border-t border-gray-100 bg-gray-50/60 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveDialog(null);
                  navigate('/attendance');
                }}
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                Open Full Attendance Page →
              </button>
              <button
                type="button"
                onClick={() => setActiveDialog(null)}
                className="px-3.5 py-1.5 rounded-lg bg-gray-900 text-white text-xs font-semibold hover:bg-gray-800 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {!onPreviewSelfie && localPreview && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setLocalPreview(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-4 border-b flex justify-between items-center">
              <h3 className="font-bold text-gray-900 text-sm">{localPreview.name} — Check-In Selfie</h3>
              <button
                type="button"
                onClick={() => setLocalPreview(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X size={18} />
              </button>
            </div>
            <img
              src={localPreview.url}
              alt={localPreview.name}
              className="w-full max-h-[70vh] object-contain bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}
