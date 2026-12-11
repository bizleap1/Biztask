import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Clock,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Camera,
  Wifi,
  MapPin,
  ShieldCheck,
  ShieldAlert,
  ExternalLink,
  CalendarDays,
  Search,
  Database,
  Home,
  X
} from 'lucide-react';
import { attendanceService } from '../services/attendanceService';
import { normalizeRole } from '../utils/roles';
import SelfieCheckInModal from '../components/SelfieCheckInModal';
import ExportAttendanceCsvButton from '../components/ExportAttendanceCsvButton';
import AttendanceMiniLog from '../components/AttendanceMiniLog';
import { readMiniLog, syncRecordsAndLeavesIntoMiniLog, type MiniLogMap } from '../utils/attendanceMiniLog';

const toIstDateKey = (value: string | Date) =>
  new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const getRecordDateKey = (rec: any): string => {
  if (typeof rec?.workDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rec.workDate)) {
    return rec.workDate.slice(0, 10);
  }
  return toIstDateKey(rec?.checkInAt || rec?.workDate || new Date());
};

const formatIstDayLabel = (dateKey: string) => {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const formatIstDayHeading = (dateKey: string, todayKey: string) => {
  const formatted = formatIstDayLabel(dateKey);
  return dateKey === todayKey ? `${formatted} (Today)` : formatted;
};

const formatIstTime = (value?: string | null) => {
  if (!value) return '—';
  return new Date(value).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export default function Attendance() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialView = searchParams.get('view') === 'all' ? 'all' : 'today';

  const [viewMode, setViewMode] = useState<'today' | 'all'>(initialView);
  const [records, setRecords] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [leaveForm, setLeaveForm] = useState({ startDate: '', endDate: '', leaveType: 'Casual', reason: '' });
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'in' | 'out' | 'leave' | 'office' | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showSelfieModal, setShowSelfieModal] = useState(false);
  const [previewSelfie, setPreviewSelfie] = useState<{ name: string; url: string; storageProvider?: string | null } | null>(null);
  const [officeNetwork, setOfficeNetwork] = useState<any>(null);
  const [officeLabelInput, setOfficeLabelInput] = useState('Office Router (Airtel)');

  // Filters for View All Records (date-wise)
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [leaveFilter, setLeaveFilter] = useState<'all' | 'pending'>('all');

  const currentUser = JSON.parse(sessionStorage.getItem('user') || '{}');
  const [miniLogMap, setMiniLogMap] = useState<MiniLogMap>(() => readMiniLog(currentUser.id));
  const normalizedRole = normalizeRole(currentUser.role || '');
  const isSuperAdmin = normalizedRole === 'SuperAdmin';
  const canSubmitLeaveOrWfh = !['SuperAdmin', 'Admin'].includes(normalizedRole);
  const canExportCsv = ['SuperAdmin', 'Admin'].includes(normalizedRole);
  const privileged = ['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead'].includes(normalizedRole);
  const canManageOffice = ['SuperAdmin', 'Admin', 'OperationsManager'].includes(normalizedRole);
  const isWfhSelected = leaveForm.leaveType === 'WFH';

  useEffect(() => {
    const paramView = searchParams.get('view');
    if (paramView === 'all') setViewMode('all');
    else if (paramView === 'today') setViewMode('today');
  }, [searchParams]);

  const switchViewMode = (mode: 'today' | 'all') => {
    setViewMode(mode);
    setSearchParams(mode === 'all' ? { view: 'all' } : {});
  };

  const load = async (opts?: { startDate?: string; endDate?: string }) => {
    try {
      setLoading(true);
      const attParams =
        opts?.startDate || opts?.endDate
          ? { startDate: opts.startDate || undefined, endDate: opts.endDate || undefined }
          : undefined;
      const [attData, leaveData, netData] = await Promise.all([
        attendanceService.getAttendance(attParams),
        attendanceService.getLeave(),
        canManageOffice ? attendanceService.getOfficeNetwork().catch(() => null) : Promise.resolve(null),
      ]);
      const attArr = Array.isArray(attData) ? attData : [];
      const leaveArr = Array.isArray(leaveData) ? leaveData : [];
      setRecords(attArr);
      setLeaves(leaveArr);
      setMiniLogMap(syncRecordsAndLeavesIntoMiniLog(currentUser.id, attArr, leaveArr));
      if (netData) {
        setOfficeNetwork(netData);
        if (netData.officeLabel) setOfficeLabelInput(netData.officeLabel);
      }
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
    r => (r.userId === currentUser.id || r.user?.id === currentUser.id) && getRecordDateKey(r) === todayKey
  );
  const hasOpenShift =
    Boolean(myTodayRecord?.checkInAt && !myTodayRecord?.checkOutAt) ||
    records.some(
      r =>
        (r.userId === currentUser.id || r.user?.id === currentUser.id) &&
        r.checkInAt &&
        !r.checkOutAt &&
        Date.now() - new Date(r.checkInAt).getTime() < 24 * 60 * 60 * 1000
    );

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter(r => {
      const dateKey = getRecordDateKey(r);
      if (viewMode === 'today' && dateKey !== todayKey) {
        return false;
      }
      if (viewMode === 'all') {
        if (startDateFilter && dateKey < startDateFilter) return false;
        if (endDateFilter && dateKey > endDateFilter) return false;
      }
      if (q) {
        const hay = `${r.user?.name || ''} ${r.user?.designation || ''} ${r.user?.role || ''} ${r.checkInIsp || ''} ${r.checkInLocation || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, viewMode, todayKey, startDateFilter, endDateFilter, searchQuery]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const r of filteredRecords) {
      const key = getRecordDateKey(r);
      const list = groups.get(key) || [];
      list.push(r);
      groups.set(key, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => b.localeCompare(a));
  }, [filteredRecords]);

  const visibleLeaves = useMemo(() => {
    if (leaveFilter === 'pending') return leaves.filter(l => l.status === 'Pending');
    return leaves;
  }, [leaves, leaveFilter]);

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

  const handleRegisterOfficeNetwork = async () => {
    setMessage(null);
    setBusyAction('office');
    try {
      let coords: { latitude?: number; longitude?: number } = {};
      if (navigator.geolocation) {
        coords = await new Promise(resolve => {
          let best: { latitude: number; longitude: number; accuracy: number } | null = null;
          let watchId: number | null = null;
          const finish = () => {
            if (watchId !== null) navigator.geolocation.clearWatch(watchId);
            resolve(best ? { latitude: best.latitude, longitude: best.longitude } : {});
          };
          const timer = setTimeout(finish, 3500);
          watchId = navigator.geolocation.watchPosition(
            pos => {
              if (!best || pos.coords.accuracy < best.accuracy) {
                best = {
                  latitude: pos.coords.latitude,
                  longitude: pos.coords.longitude,
                  accuracy: pos.coords.accuracy,
                };
              }
              if (pos.coords.accuracy <= 25) {
                clearTimeout(timer);
                finish();
              }
            },
            () => {
              clearTimeout(timer);
              finish();
            },
            { enableHighAccuracy: true, timeout: 4000, maximumAge: 0 }
          );
        });
      }
      const res = await attendanceService.registerOfficeNetwork({
        label: officeLabelInput.trim() || 'Office Router',
        ...coords,
      });
      setMessage({
        type: 'success',
        text: `Registered Office IP (${res.currentNetwork?.ip || 'detected'}) as verified office network.`,
      });
      await load();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Failed to register office network.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestLeave = async () => {
    setMessage(null);
    const effectiveEndDate = leaveForm.endDate || (isWfhSelected ? leaveForm.startDate : '');
    if (!leaveForm.startDate || !effectiveEndDate) {
      setMessage({
        type: 'error',
        text: isWfhSelected
          ? 'Please select start and end dates for your WFH request.'
          : 'Please select both start and end dates for your leave request.',
      });
      return;
    }
    setBusyAction('leave');
    try {
      await attendanceService.requestLeave({ ...leaveForm, endDate: effectiveEndDate });
      setLeaveForm(prev => ({
        startDate: '',
        endDate: '',
        leaveType: prev.leaveType === 'WFH' ? 'WFH' : 'Casual',
        reason: '',
      }));
      setMessage({
        type: 'success',
        text: isWfhSelected ? 'Work From Home (WFH) request submitted.' : 'Leave request submitted.',
      });
      await load();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.response?.data?.message || 'Unable to submit request.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleLeaveDecision = async (id: number, status: 'Approved' | 'Rejected') => {
    setMessage(null);
    try {
      const target = leaves.find(l => l.id === id);
      await attendanceService.decideLeave(id, status);
      const label = target?.leaveType === 'WFH' ? 'WFH request' : 'Leave request';
      setMessage({ type: 'success', text: `${label} ${status.toLowerCase()}.` });
      await load();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Failed to update request.' });
    }
  };

  const getBadgeClass = (networkStatus?: string | null) => {
    if (!networkStatus) return 'bg-gray-100 text-gray-700';
    if (networkStatus.includes('Verified')) return 'bg-green-100 text-green-700';
    if (networkStatus.includes('Outside')) return 'bg-red-100 text-red-700';
    return 'bg-amber-100 text-amber-800';
  };

  const todayPresentCount = records.filter(r => getRecordDateKey(r) === todayKey).length;
  const todayCheckedOutCount = records.filter(r => getRecordDateKey(r) === todayKey && Boolean(r.checkOutAt)).length;
  const pendingLeavesCount = leaves.filter(l => l.status === 'Pending').length;

  const renderRecordRow = (r: any) => (
    <div key={r.id} className="py-3 px-1 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 sm:gap-3 text-sm">
      <div className="flex items-start gap-3 min-w-0">
        {r.selfieUrl ? (
          <button
            type="button"
            onClick={() =>
              setPreviewSelfie({
                name: r.user?.name || 'Check-In Selfie',
                url: r.selfieUrl,
                storageProvider: r.storageProvider,
              })
            }
            className="shrink-0 w-12 h-12 rounded-lg overflow-hidden border border-gray-200 hover:ring-2 hover:ring-indigo-500"
            title="Click to view selfie"
          >
            <img src={r.selfieUrl} alt="Check-in selfie" className="w-full h-full object-cover" />
          </button>
        ) : (
          <div className="shrink-0 w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400">
            <Camera size={16} />
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-gray-900">{r.user?.name || 'You'}</p>
            {(r.user?.designation || r.user?.role) && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-gray-100 text-gray-600 font-medium">
                {r.user?.designation || r.user?.role}
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            In: <strong className="text-gray-700">{formatIstTime(r.checkInAt)}</strong> · Out:{' '}
            <strong className="text-gray-700">{formatIstTime(r.checkOutAt)}</strong>
          </p>
          {!isSuperAdmin && (
        <AttendanceMiniLog userId={currentUser.id} logMapOverride={miniLogMap} />
      )}

      {privileged && (r.checkInIp || r.checkInLocation || r.checkInIsp) && (
            <div className="mt-1 space-y-0.5 text-[11px] text-gray-600">
              <p className="flex items-center gap-1 flex-wrap">
                <Wifi size={11} className="text-gray-400" />
                <span>{r.checkInIsp || 'Unknown ISP'}</span>
                {r.checkInIp && <span className="font-mono text-gray-500">({r.checkInIp})</span>}
              </p>
              {r.checkInHostname && (
                <p className="text-[10px] text-gray-400 font-mono truncate">DNS: {r.checkInHostname}</p>
              )}
              <p className="flex items-center gap-1.5 flex-wrap">
                <MapPin size={11} className="text-gray-400" />
                <span>{r.checkInLocation || 'Location logged'}</span>
                {r.checkInAccuracy != null && (
                  <span className="text-[10px] text-gray-500">(±{Math.round(r.checkInAccuracy)}m)</span>
                )}
                {r.checkInLatitude != null && r.checkInLongitude != null && (
                  <a
                    href={`https://www.google.com/maps?q=${r.checkInLatitude},${r.checkInLongitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline font-medium"
                  >
                    View GPS <ExternalLink size={10} />
                  </a>
                )}
              </p>
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-row sm:flex-col items-center sm:items-end flex-wrap gap-1.5 sm:gap-1 shrink-0 pl-15 sm:pl-0">
        <span
          className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
            r.status === 'Present'
              ? 'bg-green-100 text-green-700'
              : r.status === 'Late'
              ? 'bg-amber-100 text-amber-700'
              : 'bg-gray-100 text-gray-700'
          }`}
        >
          {r.status}
        </span>
        {privileged && r.networkStatus && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${getBadgeClass(
              r.networkStatus
            )}`}
          >
            {r.networkStatus.includes('Outside') ? <ShieldAlert size={10} /> : <ShieldCheck size={10} />}
            {r.networkStatus}
          </span>
        )}
        {privileged && r.storageProvider && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${
              r.storageProvider === 'supabase'
                ? 'bg-indigo-50 text-indigo-700'
                : 'bg-gray-100 text-gray-600'
            }`}
          >
            <Database size={10} />
            {r.storageProvider === 'supabase' ? 'Supabase Bucket' : 'DB Fallback'}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {isSuperAdmin ? 'Attendance Records & Leave Approvals' : 'Attendance & Leave'}
          </h1>
          <p className="text-gray-500 text-sm mt-0.5">
            {isSuperAdmin
              ? 'Day-wise active 30-day attendance records (auto-flushed monthly), GPS/router verification, and leave approvals. Export CSV anytime.'
              : privileged
              ? 'Selfie check-in, automatic network/location verification, and leave approvals (30-day active window).'
              : 'Mark daily attendance with selfie & GPS verification and submit leave requests (IST).'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
          <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-lg border border-gray-200 bg-white p-1">
            <button
              type="button"
              onClick={() => switchViewMode('today')}
              className={`h-9 sm:h-auto inline-flex items-center justify-center px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition ${
                viewMode === 'today' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Today&apos;s Records
            </button>
            <button
              type="button"
              onClick={() => switchViewMode('all')}
              className={`h-9 sm:h-auto inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition ${
                viewMode === 'all' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <CalendarDays size={13} className="shrink-0" />
              <span className="sm:hidden">All Records</span>
              <span className="hidden sm:inline">View All Records</span>
            </button>
          </div>

          {canExportCsv && (
            <ExportAttendanceCsvButton
              buttonLabel="Export CSV (Excel)"
              extraParams={viewMode === 'all' && searchQuery ? { search: searchQuery } : undefined}
              onError={text => setMessage({ type: 'error', text })}
            />
          )}

          {!isSuperAdmin && (
            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                disabled={busyAction !== null || Boolean(myTodayRecord?.checkInAt)}
                onClick={() => setShowSelfieModal(true)}
                className="h-10 sm:h-auto justify-center inline-flex items-center gap-1.5 sm:gap-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-3 sm:px-4 py-2 rounded-lg font-medium text-xs sm:text-sm whitespace-nowrap transition"
              >
                <Camera size={15} className="shrink-0 sm:w-4 sm:h-4" />
                {myTodayRecord?.checkInAt ? (
                  <>
                    <span className="sm:hidden">In ({formatIstTime(myTodayRecord.checkInAt)})</span>
                    <span className="hidden sm:inline">{`Checked In (${formatIstTime(myTodayRecord.checkInAt)})`}</span>
                  </>
                ) : (
                  <>
                    <span className="sm:hidden">Check In</span>
                    <span className="hidden sm:inline">Check In (Selfie)</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={busyAction !== null || Boolean(myTodayRecord?.checkOutAt)}
                onClick={handleCheckOut}
                className={`h-10 sm:h-auto justify-center inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg font-medium text-xs sm:text-sm whitespace-nowrap transition ${
                  hasOpenShift
                    ? 'bg-gray-900 hover:bg-gray-800 text-white'
                    : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                <LogOut size={15} className="shrink-0 sm:w-4 sm:h-4" />
                {busyAction === 'out' ? (
                  'Checking Out...'
                ) : myTodayRecord?.checkOutAt ? (
                  <>
                    <span className="sm:hidden">Out ({formatIstTime(myTodayRecord.checkOutAt)})</span>
                    <span className="hidden sm:inline">{`Checked Out (${formatIstTime(myTodayRecord.checkOutAt)})`}</span>
                  </>
                ) : (
                  'Check Out'
                )}
              </button>
            </div>
          )}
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

      {!isSuperAdmin && (
        <AttendanceMiniLog userId={currentUser.id} logMapOverride={miniLogMap} />
      )}

      {privileged && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-white border border-gray-100 rounded-xl p-3.5 sm:p-4 shadow-sm">
            <p className="text-[11px] sm:text-xs font-medium text-gray-500 truncate">Checked In Today</p>
            <p className="text-xl sm:text-2xl font-bold text-gray-900 mt-1">{todayPresentCount}</p>
          </div>
          <div className="bg-white border border-gray-100 rounded-xl p-3.5 sm:p-4 shadow-sm">
            <p className="text-[11px] sm:text-xs font-medium text-gray-500 truncate">Checked Out Today</p>
            <p className="text-xl sm:text-2xl font-bold text-gray-900 mt-1">{todayCheckedOutCount}</p>
          </div>
          <div className="col-span-2 sm:col-span-1 bg-white border border-gray-100 rounded-xl p-3.5 sm:p-4 shadow-sm">
            <p className="text-[11px] sm:text-xs font-medium text-gray-500 truncate">Pending Leave / WFH</p>
            <p className="text-xl sm:text-2xl font-bold text-amber-600 mt-1">{pendingLeavesCount}</p>
          </div>
        </div>
      )}

      {canManageOffice && officeNetwork && (
        <div className="space-y-3">
          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-bold text-gray-900 text-sm flex items-center gap-2">
                <Wifi size={16} className="text-indigo-600" /> Office Router / Network Verification
              </h2>
              <p className="text-xs text-gray-600">
                Current detected network: <strong>{officeNetwork.currentNetwork?.ip}</strong>
                {officeNetwork.currentNetwork?.isp ? ` · ISP: ${officeNetwork.currentNetwork.isp}` : ''}
                {officeNetwork.currentNetwork?.hostname ? ` · DNS: ${officeNetwork.currentNetwork.hostname}` : ''}
                {officeNetwork.currentNetwork?.location ? ` · ${officeNetwork.currentNetwork.location}` : ''}
              </p>
              <p className="text-xs text-gray-500">
                Registered Office IP(s):{' '}
                {officeNetwork.allowedIps?.length ? (
                  <span className="font-mono text-gray-800">{officeNetwork.allowedIps.join(', ')}</span>
                ) : (
                  <span className="text-amber-600 font-medium">
                    Not configured yet — connect to your office Wi-Fi and click Set Current Wi-Fi as Office
                  </span>
                )}
              </p>
              {officeNetwork.storageStatus && (
                <p className="text-xs text-gray-500 flex items-center gap-1.5 pt-0.5">
                  <Database size={12} className={officeNetwork.storageStatus.reachable ? 'text-green-600' : 'text-amber-600'} />
                  <span>
                    Supabase Bucket (<strong>{officeNetwork.storageStatus.bucket}</strong>):{' '}
                    {officeNetwork.storageStatus.reachable ? (
                      <span className="text-green-700 font-medium">Connected — selfies saved to Supabase Storage</span>
                    ) : (
                      <span className="text-amber-700 font-medium">
                        Unreachable ({officeNetwork.storageStatus.error || 'check SUPABASE_URL in .env'}) — using DB fallback
                      </span>
                    )}
                  </span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={officeLabelInput}
                onChange={e => setOfficeLabelInput(e.target.value)}
                placeholder="Router label (e.g. Airtel Kaush)"
                className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={busyAction === 'office'}
                onClick={handleRegisterOfficeNetwork}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold disabled:opacity-50"
              >
                <ShieldCheck size={14} />
                {busyAction === 'office' ? 'Saving...' : 'Set Current Wi-Fi as Office'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-gray-100 rounded-xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
            <div>
              <h2 className="font-bold text-gray-900 flex items-start sm:items-center gap-2 text-base">
                <Clock size={18} className="text-indigo-600 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  {viewMode === 'today'
                    ? `Today's Attendance — ${formatIstDayLabel(todayKey)}`
                    : 'All Attendance Records (Date-Wise)'}
                </span>
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                {viewMode === 'today'
                  ? 'Showing today’s IST records only. A new daily record starts automatically at 12:00 AM IST.'
                  : 'Browse complete historical attendance grouped date-wise across all employees.'}
              </p>
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-3 pt-1 sm:pt-0 shrink-0">
              <span className="text-xs text-gray-500">{filteredRecords.length} record(s)</span>
              {viewMode === 'today' && (
                <button
                  type="button"
                  onClick={() => switchViewMode('all')}
                  className="text-xs font-semibold text-indigo-600 hover:underline whitespace-nowrap"
                >
                  View All Records →
                </button>
              )}
            </div>
          </div>

          {viewMode === 'all' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-gray-50 p-3 rounded-lg border border-gray-200">
              <div className="sm:col-span-2 relative">
                <Search size={14} className="absolute left-2.5 top-2.5 text-gray-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search employee, designation, ISP, location..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white"
                />
              </div>
              <input
                type="date"
                value={startDateFilter}
                onChange={e => setStartDateFilter(e.target.value)}
                aria-label="Filter from date"
                className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={endDateFilter}
                  onChange={e => setEndDateFilter(e.target.value)}
                  aria-label="Filter to date"
                  className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                />
                {(searchQuery || startDateFilter || endDateFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStartDateFilter('');
                      setEndDateFilter('');
                    }}
                    className="px-2 py-1.5 text-xs text-gray-600 hover:text-gray-900 border border-gray-300 rounded-lg bg-white shrink-0"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}

          {loading ? (
            <p className="text-sm text-gray-500 py-6 text-center">Loading attendance...</p>
          ) : groupedByDate.length === 0 ? (
            <div className="py-6 sm:py-8 px-4 text-center border border-dashed border-gray-200 rounded-xl bg-gray-50/50 space-y-2">
              <p className="text-sm text-gray-600">
                {viewMode === 'today'
                  ? `No attendance check-ins recorded yet for today (${formatIstDayLabel(todayKey)}).`
                  : 'No attendance records match the selected filters.'}
              </p>
              {viewMode === 'today' && records.length > 0 && (
                <button
                  type="button"
                  onClick={() => switchViewMode('all')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-gray-900 text-white rounded-lg text-xs font-medium hover:bg-gray-800"
                >
                  <CalendarDays size={13} /> View Previous Days ({records.length} records)
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4 max-h-[620px] overflow-y-auto pr-1">
              {groupedByDate.map(([dateKey, dayRecords]) => {
                const dayOutCount = dayRecords.filter(r => Boolean(r.checkOutAt)).length;
                return (
                  <div key={dateKey} className="border border-gray-200 rounded-xl overflow-hidden">
                    <div className="bg-gray-50 px-4 py-2.5 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CalendarDays size={15} className="text-indigo-600" />
                        <span className="font-semibold text-gray-900 text-sm">
                          {formatIstDayHeading(dateKey, todayKey)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded-full bg-green-100 text-green-800 font-medium">
                          {dayRecords.length} Present
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-medium">
                          {dayOutCount} Checked Out
                        </span>
                      </div>
                    </div>
                    <div className="divide-y divide-gray-100 px-3">
                      {dayRecords.map(renderRecordRow)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white border border-gray-100 rounded-xl p-4 sm:p-5 shadow-sm space-y-3 h-fit">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-gray-900">
              {canSubmitLeaveOrWfh ? 'Leave & WFH Requests' : 'Leave & WFH Approvals'}
            </h2>

            {privileged && (
              <div className="inline-flex rounded-lg border border-gray-200 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setLeaveFilter('all')}
                  className={`px-2 py-0.5 rounded font-medium ${
                    leaveFilter === 'all' ? 'bg-gray-900 text-white' : 'text-gray-600'
                  }`}
                >
                  All ({leaves.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLeaveFilter('pending')}
                  className={`px-2 py-0.5 rounded font-medium ${
                    leaveFilter === 'pending' ? 'bg-gray-900 text-white' : 'text-gray-600'
                  }`}
                >
                  Pending ({pendingLeavesCount})
                </button>
              </div>
            )}
          </div>

          {canExportCsv && (
            <ExportAttendanceCsvButton
              buttonLabel="Export CSV (Excel)"
              extraParams={viewMode === 'all' && searchQuery ? { search: searchQuery } : undefined}
              onError={text => setMessage({ type: 'error', text })}
            />
          )}

          {canSubmitLeaveOrWfh && (
            <div className="space-y-2.5">
              {/* Quick Mode Switcher: Leave vs Work From Home (WFH) */}
              <div className="grid grid-cols-2 rounded-lg border border-gray-200 bg-gray-50 p-1 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setLeaveForm(prev => ({
                      ...prev,
                      leaveType: prev.leaveType === 'WFH' ? 'Casual' : prev.leaveType,
                    }))
                  }
                  className={`py-1.5 px-2.5 rounded-md text-xs font-semibold transition ${
                    !isWfhSelected
                      ? 'bg-white text-gray-900 shadow-xs border border-gray-200/80'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Leave Request
                </button>
                <button
                  type="button"
                  onClick={() => setLeaveForm(prev => ({ ...prev, leaveType: 'WFH' }))}
                  className={`py-1.5 px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition ${
                    isWfhSelected
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Home size={13} /> WFH Request
                </button>
              </div>

              {isWfhSelected && (
                <div className="px-3 py-2 rounded-lg bg-sky-50 border border-sky-200 text-[11px] text-sky-900">
                  Requesting <strong>Work From Home (WFH)</strong> — select date(s) and mention your tasks/plan for approval.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Start Date</label>
                  <input
                    type="date"
                    className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                    value={leaveForm.startDate}
                    onChange={e => {
                      const nextStart = e.target.value;
                      setLeaveForm(prev => ({
                        ...prev,
                        startDate: nextStart,
                        endDate: !prev.endDate || prev.endDate < nextStart ? nextStart : prev.endDate,
                      }));
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">End Date</label>
                  <input
                    type="date"
                    className="w-full border border-gray-300 p-2 rounded-lg text-sm"
                    value={leaveForm.endDate}
                    min={leaveForm.startDate || undefined}
                    onChange={e => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-2">
                {!isWfhSelected && (
                  <select
                    className="w-full border border-gray-300 p-2 rounded-lg text-sm bg-white"
                    value={leaveForm.leaveType}
                    onChange={e => setLeaveForm({ ...leaveForm, leaveType: e.target.value })}
                  >
                    <option value="Casual">Casual Leave</option>
                    <option value="Sick">Sick Leave</option>
                    <option value="Earned">Earned Leave</option>
                    <option value="Unpaid">Unpaid Leave</option>
                    <option value="WFH">Work From Home (WFH)</option>
                  </select>
                )}
                <input
                  placeholder={isWfhSelected ? 'WFH reason / tasks planned' : 'Reason'}
                  className={`${isWfhSelected ? 'sm:col-span-3' : 'sm:col-span-2'} border border-gray-300 p-2 rounded-lg text-sm`}
                  value={leaveForm.reason}
                  onChange={e => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                />
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleRequestLeave}
                className={`${
                  isWfhSelected
                    ? 'bg-sky-600 hover:bg-sky-700'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                } disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium w-full inline-flex items-center justify-center gap-1.5`}
              >
                {isWfhSelected && <Home size={15} />}
                {busyAction === 'leave'
                  ? 'Submitting...'
                  : isWfhSelected
                  ? 'Request WFH'
                  : 'Request Leave'}
              </button>
            </div>
          )}

          <div className="divide-y divide-gray-100 max-h-[460px] overflow-y-auto pt-1">
            {visibleLeaves.length === 0 ? (
              <p className="text-sm text-gray-500 py-4 text-center">No leave or WFH requests.</p>
            ) : (
              visibleLeaves.map(l => {
                const isWfhItem = l.leaveType === 'WFH';
                return (
                  <div key={l.id} className="py-2.5 text-sm flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-medium text-gray-900">
                          {l.user?.name || 'Employee'}
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            isWfhItem
                              ? 'bg-sky-100 text-sky-800 border border-sky-200'
                              : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {isWfhItem ? 'WFH' : l.leaveType}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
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
                );
              })
            )}
          </div>
        </div>
      </div>

      {!isSuperAdmin && (
        <SelfieCheckInModal
          open={showSelfieModal}
          onClose={() => setShowSelfieModal(false)}
          onSuccess={async () => {
            setMessage({ type: 'success', text: 'Checked in with selfie & GPS/network verification.' });
            await load();
          }}
        />
      )}

      {previewSelfie && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewSelfie(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-4 border-b flex justify-between items-center">
              <div>
                <h3 className="font-bold text-gray-900 text-sm">{previewSelfie.name} — Check-In Selfie</h3>
                {previewSelfie.storageProvider && (
                  <p className="text-[11px] text-gray-500">
                    Stored in: {previewSelfie.storageProvider === 'supabase' ? 'Supabase Storage Bucket' : 'Database Fallback'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewSelfie(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X size={18} />
              </button>
            </div>
            <img src={previewSelfie.url} alt={previewSelfie.name} className="w-full max-h-[70vh] object-contain bg-black" />
          </div>
        </div>
      )}
    </div>
  );
}
