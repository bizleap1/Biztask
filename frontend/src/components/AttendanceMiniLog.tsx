import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { readMiniLog, type MiniLogMap } from '../utils/attendanceMiniLog';

interface AttendanceMiniLogProps {
  userId?: number | string | null;
  logMapOverride?: MiniLogMap;
  title?: string;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const formatIstTime = (val?: string | null) =>
  val
    ? new Date(val).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

export default function AttendanceMiniLog({
  userId,
  logMapOverride,
  title = 'My Attendance Mini-Log',
}: AttendanceMiniLogProps) {
  const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const [monthKey, setMonthKey] = useState(todayIst.slice(0, 7));
  const [selectedDay, setSelectedDay] = useState<string>(todayIst);
  const [logMap, setLogMap] = useState<MiniLogMap>(() => logMapOverride || readMiniLog(userId));

  useEffect(() => {
    if (logMapOverride) {
      setLogMap(logMapOverride);
    } else {
      setLogMap(readMiniLog(userId));
    }
  }, [userId, logMapOverride]);

  const shiftMonth = (delta: number) => {
    const [y, m] = monthKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonthKey(dt.toISOString().slice(0, 7));
  };

  const { monthLabel, cells, stats } = useMemo(() => {
    const [year, month] = monthKey.split('-').map(Number);
    const firstUtc = new Date(Date.UTC(year, month - 1, 1));
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    // Monday = 0 ... Sunday = 6
    const startOffset = (firstUtc.getUTCDay() + 6) % 7;

    const label = firstUtc.toLocaleDateString('en-IN', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    });

    const dayCells: Array<{
      dateKey: string;
      dayNum: number;
      isSunday: boolean;
      isFuture: boolean;
      state: 'present' | 'leave' | 'absent' | 'weekend' | 'upcoming';
    }> = [];

    let presentCount = 0;
    let leaveCount = 0;
    let absentCount = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${monthKey}-${String(day).padStart(2, '0')}`;
      const dt = new Date(Date.UTC(year, month - 1, day));
      const isSunday = dt.getUTCDay() === 0;
      const isFuture = dateKey > todayIst;
      const entry = logMap[dateKey];

      let state: 'present' | 'leave' | 'absent' | 'weekend' | 'upcoming' = 'upcoming';
      if (entry?.status === 'Present') {
        state = 'present';
        presentCount++;
      } else if (entry?.status === 'Leave') {
        state = 'leave';
        leaveCount++;
      } else if (isFuture) {
        state = 'upcoming';
      } else if (isSunday) {
        state = 'weekend';
      } else {
        state = 'absent';
        absentCount++;
      }

      dayCells.push({ dateKey, dayNum: day, isSunday, isFuture, state });
    }

    const workingElapsed = presentCount + absentCount;
    const rate = workingElapsed > 0 ? Math.round((presentCount / workingElapsed) * 100) : 100;

    return {
      monthLabel: label,
      cells: { startOffset, dayCells },
      stats: { presentCount, leaveCount, absentCount, rate },
    };
  }, [monthKey, logMap, todayIst]);

  const selectedInfo = logMap[selectedDay];
  const selectedCell = cells.dayCells.find(c => c.dateKey === selectedDay);
  const selectedReadableDate = (() => {
    const [y, m, d] = selectedDay.split('-').map(Number);
    if (!y || !m || !d) return selectedDay;
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
      timeZone: 'UTC',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  })();

  return (
    <div className="bg-white p-4 sm:p-5 rounded-xl border border-gray-100 shadow-sm space-y-3.5">
      {/* Header + Month Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
            <CalendarDays size={17} className="text-indigo-600 shrink-0" />
            <span>{title}</span>
          </h2>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Date-wise LMS attendance overview synced locally on your browser.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 bg-gray-50 border border-gray-200 rounded-lg p-1">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="p-1 rounded hover:bg-white text-gray-600"
            aria-label="Previous month"
          >
            <ChevronLeft size={15} />
          </button>
          <span className="px-2 text-xs font-semibold text-gray-800 min-w-[106px] text-center">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="p-1 rounded hover:bg-white text-gray-600"
            aria-label="Next month"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>

      {/* Summary Badges + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
            Present: {stats.presentCount}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
            Leave: {stats.leaveCount}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 font-semibold">
            No Log: {stats.absentCount}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
            {stats.rate}%
          </span>
        </div>

        <div className="hidden sm:flex items-center gap-3 text-gray-500">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> P = Present
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> L = Leave
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-400" /> A = No Log
          </span>
        </div>
      </div>

      {/* LMS 7-Column Calendar Grid */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
        {WEEKDAYS.map(wd => (
          <div key={wd} className="text-[10px] font-semibold uppercase text-gray-400 pb-1">
            {wd}
          </div>
        ))}

        {Array.from({ length: cells.startOffset }).map((_, i) => (
          <div key={`blank-${i}`} className="h-9 sm:h-10" />
        ))}

        {cells.dayCells.map(cell => {
          const isToday = cell.dateKey === todayIst;
          const isSelected = cell.dateKey === selectedDay;

          const toneClass =
            cell.state === 'present'
              ? 'bg-emerald-100/90 text-emerald-900 border-emerald-200 hover:bg-emerald-200/70'
              : cell.state === 'leave'
              ? 'bg-amber-100/90 text-amber-900 border-amber-200 hover:bg-amber-200/70'
              : cell.state === 'absent'
              ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100/70'
              : cell.state === 'weekend'
              ? 'bg-gray-50 text-gray-400 border-gray-100'
              : 'bg-white text-gray-400 border-gray-100';

          const letter =
            cell.state === 'present'
              ? 'P'
              : cell.state === 'leave'
              ? 'L'
              : cell.state === 'absent'
              ? 'A'
              : cell.state === 'weekend'
              ? 'Sun'
              : '·';

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => setSelectedDay(cell.dateKey)}
              className={`h-10 sm:h-11 rounded-lg border flex flex-col items-center justify-center leading-none transition ${toneClass} ${
                isSelected ? 'ring-2 ring-indigo-600 ring-offset-1' : isToday ? 'ring-1 ring-indigo-400' : ''
              }`}
              title={`${cell.dateKey} (${cell.state})`}
            >
              <span className="text-[11px] font-bold">{cell.dayNum}</span>
              <span className="text-[9px] font-semibold mt-0.5 opacity-85">{letter}</span>
            </button>
          );
        })}
      </div>

      {/* Selected Day Detail Bar */}
      <div className="px-3 py-2 rounded-lg bg-gray-50 border border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-gray-800">{selectedReadableDate}</span>
        {selectedInfo?.status === 'Present' ? (
          <span className="text-emerald-700 font-medium">
            Present · In: {formatIstTime(selectedInfo.checkInAt)}
            {selectedInfo.checkOutAt ? ` · Out: ${formatIstTime(selectedInfo.checkOutAt)}` : ' · Checked In'}
          </span>
        ) : selectedInfo?.status === 'Leave' ? (
          <span className={selectedInfo.leaveType === 'WFH' ? 'text-sky-700 font-medium' : 'text-amber-700 font-medium'}>
            {selectedInfo.leaveType === 'WFH'
              ? 'Approved WFH'
              : `Approved Leave (${selectedInfo.leaveType || 'Leave'})`}
          </span>
        ) : selectedCell?.isSunday ? (
          <span className="text-gray-500">Sunday (Weekly Off)</span>
        ) : selectedCell?.isFuture ? (
          <span className="text-gray-400">Upcoming date</span>
        ) : (
          <span className="text-red-600 font-medium">No check-in logged locally for this date</span>
        )}
      </div>
    </div>
  );
}
