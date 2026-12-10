import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, Download } from 'lucide-react';
import { attendanceService, type AttendanceQueryParams } from '../services/attendanceService';

interface ExportAttendanceCsvButtonProps {
  extraParams?: Omit<AttendanceQueryParams, 'date' | 'startDate' | 'endDate' | 'range' | 'month'>;
  buttonLabel?: string;
  className?: string;
  onError?: (message: string) => void;
}

export default function ExportAttendanceCsvButton({
  extraParams,
  buttonLabel = 'Export CSV',
  className = '',
  onError,
}: ExportAttendanceCsvButtonProps) {
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const currentMonth = todayIst.slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [customStart, setCustomStart] = useState(todayIst);
  const [customEnd, setCustomEnd] = useState(todayIst);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const computeWeekRangeLabel = () => {
    const [y, m, d] = todayIst.split('-').map(Number);
    const utcMid = new Date(Date.UTC(y, m - 1, d));
    const diffToMon = (utcMid.getUTCDay() + 6) % 7;
    const mon = new Date(utcMid.getTime() - diffToMon * 86400000);
    const fmt = (dt: Date) =>
      dt.toLocaleDateString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short' });
    return `${fmt(mon)} – ${fmt(utcMid)}`;
  };

  const computeLast7Days = () => {
    const [y, m, d] = todayIst.split('-').map(Number);
    const end = new Date(Date.UTC(y, m - 1, d));
    const start = new Date(end.getTime() - 6 * 86400000);
    const fmt = (dt: Date) =>
      dt.toLocaleDateString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short' });
    return {
      startStr: start.toISOString().slice(0, 10),
      endStr: todayIst,
      label: `${fmt(start)} – ${fmt(end)}`,
    };
  };

  const todayFormatted = (() => {
    const [y, m, d] = todayIst.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
      timeZone: 'UTC',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  })();

  const currentMonthFormatted = (() => {
    const [y, m] = currentMonth.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
      timeZone: 'UTC',
      month: 'short',
      year: 'numeric',
    });
  })();

  const last7 = computeLast7Days();

  const runExport = async (params: AttendanceQueryParams) => {
    setExporting(true);
    try {
      await attendanceService.exportAttendanceCsv({
        ...extraParams,
        ...params,
      });
      setOpen(false);
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Unable to export attendance CSV.';
      if (onError) onError(msg);
      else console.error(msg, err);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        disabled={exporting}
        onClick={() => setOpen(prev => !prev)}
        className="w-full h-10 sm:h-auto justify-center inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold transition whitespace-nowrap disabled:opacity-50"
      >
        <Download size={14} className="shrink-0" />
        <span>{exporting ? 'Exporting...' : buttonLabel}</span>
        <ChevronDown size={13} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 w-72 max-w-[calc(100vw-2rem)] bg-white rounded-xl border border-gray-200 shadow-xl z-40 p-2.5 space-y-2 text-left">
          <div className="px-1.5 pt-0.5 pb-1 border-b border-gray-100">
            <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
              <CalendarDays size={12} className="text-emerald-600" />
              Export Excel CSV By Period
            </p>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              disabled={exporting}
              onClick={() => runExport({ range: 'day' })}
              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-emerald-50 text-left transition disabled:opacity-50"
            >
              <span className="text-xs font-semibold text-gray-900">Today (Daily)</span>
              <span className="text-[11px] text-gray-500">{todayFormatted}</span>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() => runExport({ range: 'week' })}
              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-emerald-50 text-left transition disabled:opacity-50"
            >
              <span className="text-xs font-semibold text-gray-900">This Week</span>
              <span className="text-[11px] text-gray-500">{computeWeekRangeLabel()}</span>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() => runExport({ startDate: last7.startStr, endDate: last7.endStr })}
              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-emerald-50 text-left transition disabled:opacity-50"
            >
              <span className="text-xs font-semibold text-gray-900">Last 7 Days</span>
              <span className="text-[11px] text-gray-500">{last7.label}</span>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() => runExport({ range: 'month' })}
              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-emerald-50 text-left transition disabled:opacity-50"
            >
              <span className="text-xs font-semibold text-gray-900">This Month</span>
              <span className="text-[11px] text-gray-500">{currentMonthFormatted}</span>
            </button>
          </div>

          <div className="pt-2 border-t border-gray-100 space-y-1.5">
            <label className="block text-[11px] font-semibold text-gray-600 px-1">
              Specific Month
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="month"
                value={selectedMonth}
                max={currentMonth}
                onChange={e => setSelectedMonth(e.target.value)}
                className="flex-1 min-w-0 border border-gray-200 rounded-lg px-2 py-1.5 text-xs text-gray-800"
              />
              <button
                type="button"
                disabled={exporting || !selectedMonth}
                onClick={() => runExport({ range: 'month', month: selectedMonth })}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
              >
                Download
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-gray-100 space-y-1.5">
            <label className="block text-[11px] font-semibold text-gray-600 px-1">
              Custom Date Range
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="date"
                value={customStart}
                max={todayIst}
                onChange={e => setCustomStart(e.target.value)}
                aria-label="Export from date"
                className="border border-gray-200 rounded-lg px-2 py-1 text-[11px] text-gray-800"
              />
              <input
                type="date"
                value={customEnd}
                max={todayIst}
                onChange={e => setCustomEnd(e.target.value)}
                aria-label="Export to date"
                className="border border-gray-200 rounded-lg px-2 py-1 text-[11px] text-gray-800"
              />
            </div>
            <button
              type="button"
              disabled={exporting || !customStart || !customEnd || customEnd < customStart}
              onClick={() => runExport({ startDate: customStart, endDate: customEnd })}
              className="w-full py-1.5 rounded-lg bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              Export Custom Range CSV
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
