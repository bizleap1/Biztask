import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Edit,
  Eye,
  FileSpreadsheet,
  Plus,
  Send,
  Sparkles,
} from 'lucide-react';
import { dailyReportService } from '../services/dailyReportService';

interface MonthlyReportSectionProps {
  reports: any[];
  onAddDailyForDate: (dateKey: string) => void;
  onViewDailyReport: (report: any) => void;
  onEditDailyReport: (report: any) => void;
}

const toIstDateKey = (value: string | Date) =>
  new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export default function MonthlyReportSection({
  reports,
  onAddDailyForDate,
  onViewDailyReport,
  onEditDailyReport,
}: MonthlyReportSectionProps) {
  const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const currentMonth = todayIst.slice(0, 7);

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [dayFilter, setDayFilter] = useState<'all' | 'submitted' | 'missing'>('all');
  const [monthlyReports, setMonthlyReports] = useState<any[]>([]);
  const [loadingMonthly, setLoadingMonthly] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [summaryCompleted, setSummaryCompleted] = useState('');
  const [keyAchievements, setKeyAchievements] = useState('');
  const [pendingWork, setPendingWork] = useState('');
  const [blockers, setBlockers] = useState('');
  const [nextMonthPlan, setNextMonthPlan] = useState('');

  const fetchMonthly = useCallback(async () => {
    setLoadingMonthly(true);
    try {
      const data = await dailyReportService.getMonthlyReports({ scope: 'my' });
      setMonthlyReports(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to fetch monthly reports', err);
    } finally {
      setLoadingMonthly(false);
    }
  }, []);

  useEffect(() => {
    void fetchMonthly();
  }, [fetchMonthly]);

  const existingForMonth = useMemo(
    () => monthlyReports.find((m) => m.month === selectedMonth) || null,
    [monthlyReports, selectedMonth]
  );

  // Build date-wise rows for the selected month using already-fetched daily reports
  const { dateRows, submittedReportsInMonth, stats } = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const totalDaysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const maxDayToShow =
      selectedMonth === currentMonth
        ? Number(todayIst.slice(8, 10))
        : selectedMonth < currentMonth
        ? totalDaysInMonth
        : 0;

    const reportByDate = new Map<string, any>();
    for (const r of reports) {
      const key = toIstDateKey(r.reportDate);
      if (key.startsWith(`${selectedMonth}-`) && !reportByDate.has(key)) {
        reportByDate.set(key, r);
      }
    }

    const rows: Array<{
      dateKey: string;
      readable: string;
      isSunday: boolean;
      report: any | null;
    }> = [];

    let submittedCount = 0;
    let reviewedCount = 0;
    let missingWorkdays = 0;

    for (let day = 1; day <= maxDayToShow; day++) {
      const dateKey = `${selectedMonth}-${String(day).padStart(2, '0')}`;
      const dt = new Date(Date.UTC(year, month - 1, day));
      const isSunday = dt.getUTCDay() === 0;
      const rep = reportByDate.get(dateKey) || null;
      if (rep) {
        submittedCount++;
        if (rep.status === 'Reviewed') reviewedCount++;
      } else if (!isSunday) {
        missingWorkdays++;
      }
      rows.push({
        dateKey,
        readable: dt.toLocaleDateString('en-IN', {
          timeZone: 'UTC',
          day: '2-digit',
          month: 'short',
          weekday: 'short',
        }),
        isSunday,
        report: rep,
      });
    }

    const matchedChronological = rows
      .map((r) => r.report)
      .filter(Boolean);

    return {
      dateRows: rows.reverse(), // newest date first for easy tracking
      submittedReportsInMonth: matchedChronological,
      stats: { submittedCount, reviewedCount, missingWorkdays },
    };
  }, [reports, selectedMonth, currentMonth, todayIst]);

  const buildAutoSummaryFromDaily = useCallback(
    (monthRows: any[]) => {
      if (monthRows.length === 0) {
        return {
          completed: '',
          pending: '',
          blockersText: '',
          plan: '',
        };
      }
      const completedLines = monthRows.map((r) => {
        const dtLabel = new Date(r.reportDate).toLocaleDateString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
        });
        return `[${dtLabel}] ${String(r.workCompleted || '').trim()}`;
      });
      const latest = monthRows[monthRows.length - 1];
      const blockerLines = monthRows
        .filter((r) => r.blockers && String(r.blockers).trim())
        .map((r) => {
          const dtLabel = new Date(r.reportDate).toLocaleDateString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit',
            month: 'short',
          });
          return `[${dtLabel}] ${String(r.blockers).trim()}`;
        });

      return {
        completed: completedLines.join('\n'),
        pending: latest?.pendingWork || '',
        blockersText: blockerLines.join('\n'),
        plan: latest?.tomorrowPlan || '',
      };
    },
    []
  );

  // Sync form fields when switching month or receiving saved monthly report
  useEffect(() => {
    if (existingForMonth) {
      setSummaryCompleted(existingForMonth.summaryCompleted || '');
      setKeyAchievements(existingForMonth.keyAchievements || '');
      setPendingWork(existingForMonth.pendingWork || '');
      setBlockers(existingForMonth.blockers || '');
      setNextMonthPlan(existingForMonth.nextMonthPlan || '');
    } else {
      const auto = buildAutoSummaryFromDaily(submittedReportsInMonth);
      setSummaryCompleted(auto.completed);
      setKeyAchievements('');
      setPendingWork(auto.pending);
      setBlockers(auto.blockersText);
      setNextMonthPlan(auto.plan);
    }
  }, [existingForMonth, selectedMonth, buildAutoSummaryFromDaily, submittedReportsInMonth]);

  const handleAutoFill = () => {
    const auto = buildAutoSummaryFromDaily(submittedReportsInMonth);
    if (!auto.completed) {
      setFeedbackBanner({
        type: 'error',
        text: 'No daily reports found for this month yet. Add day reports above first.',
      });
      return;
    }
    setSummaryCompleted(auto.completed);
    setPendingWork(auto.pending);
    setBlockers(auto.blockersText);
    setNextMonthPlan(auto.plan);
    setFeedbackBanner({
      type: 'success',
      text: `Pulled ${submittedReportsInMonth.length} daily report(s) into your monthly summary.`,
    });
  };

  const handleSubmitMonthly = async (e: FormEvent) => {
    e.preventDefault();
    setFeedbackBanner(null);
    if (!summaryCompleted.trim()) {
      setFeedbackBanner({ type: 'error', text: 'Please fill in the Monthly Work Completed summary.' });
      return;
    }
    setSubmitting(true);
    try {
      await dailyReportService.submitMonthlyReport({
        month: selectedMonth,
        summaryCompleted,
        keyAchievements,
        pendingWork,
        blockers,
        nextMonthPlan,
      });
      await fetchMonthly();
      setFeedbackBanner({
        type: 'success',
        text: `Monthly report for ${selectedMonth} submitted successfully!`,
      });
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to submit monthly report.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const visibleDateRows = useMemo(() => {
    if (dayFilter === 'submitted') return dateRows.filter((r) => Boolean(r.report));
    if (dayFilter === 'missing') return dateRows.filter((r) => !r.report && !r.isSunday);
    return dateRows;
  }, [dateRows, dayFilter]);

  const monthTitleLabel = (() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    });
  })();

  return (
    <div className="space-y-6">
      {/* Top Month Picker & Summary Cards */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
              <FileSpreadsheet size={18} className="text-indigo-600 shrink-0" />
              <span>Monthly Report Builder — {monthTitleLabel}</span>
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              All daily reports submitted for {monthTitleLabel} are automatically fetched below. Add any missing dates and submit your monthly summary.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="monthly-report-picker" className="text-xs font-medium text-gray-600 shrink-0">
              Month:
            </label>
            <input
              id="monthly-report-picker"
              type="month"
              value={selectedMonth}
              max={currentMonth}
              onChange={(e) => {
                setSelectedMonth(e.target.value);
                setFeedbackBanner(null);
              }}
              className="border border-gray-300 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-medium bg-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-100">
            <p className="text-[11px] font-medium text-indigo-700">Daily Reports Fetched</p>
            <p className="text-xl font-bold text-indigo-900 mt-0.5">{stats.submittedCount}</p>
          </div>
          <div className="p-3 rounded-lg bg-red-50 border border-red-100">
            <p className="text-[11px] font-medium text-red-700">Missing Workdays</p>
            <p className="text-xl font-bold text-red-900 mt-0.5">{stats.missingWorkdays}</p>
          </div>
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-100">
            <p className="text-[11px] font-medium text-emerald-700">Reviewed Daily</p>
            <p className="text-xl font-bold text-emerald-900 mt-0.5">{stats.reviewedCount}</p>
          </div>
          <div className="p-3 rounded-lg bg-gray-50 border border-gray-200">
            <p className="text-[11px] font-medium text-gray-600">Monthly Status</p>
            <p className="text-sm font-bold text-gray-900 mt-1.5">
              {loadingMonthly ? 'Checking...' : existingForMonth?.status || 'Not Submitted'}
            </p>
          </div>
        </div>
      </div>

      {/* Date-wise Tracker */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-gray-900 flex items-center gap-2">
              <CalendarDays size={16} className="text-indigo-600" />
              Date-Wise Daily Submissions ({monthTitleLabel})
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Track every date and add any missed daily report before submitting your monthly report.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([
              ['all', `All Days (${dateRows.length})`],
              ['submitted', `Submitted (${stats.submittedCount})`],
              ['missing', `Missing (${stats.missingWorkdays})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDayFilter(key)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  dayFilter === key
                    ? 'bg-gray-900 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {visibleDateRows.length === 0 ? (
          <div className="p-6 text-center text-xs text-gray-500">
            No dates match this filter for {monthTitleLabel}.
          </div>
        ) : (
          <div className="divide-y divide-gray-100 max-h-96 overflow-y-auto">
            {visibleDateRows.map((row) => (
              <div
                key={row.dateKey}
                className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-gray-50/70"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-semibold text-gray-900">
                      {row.readable}
                    </span>
                    {row.report ? (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          row.report.status === 'Reviewed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : row.report.status === 'Needs Correction'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-indigo-100 text-indigo-700'
                        }`}
                      >
                        {row.report.status}
                      </span>
                    ) : row.isSunday ? (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 text-gray-500">
                        Sunday
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                        Missing
                      </span>
                    )}
                  </div>
                  {row.report ? (
                    <p className="text-xs text-gray-600 line-clamp-2">{row.report.workCompleted}</p>
                  ) : (
                    !row.isSunday && (
                      <p className="text-xs text-gray-400">No daily report submitted for {row.dateKey}</p>
                    )
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {row.report ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onViewDailyReport(row.report)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-medium"
                      >
                        <Eye size={13} /> View
                      </button>
                      {(row.report.status === 'Submitted' || row.report.status === 'Needs Correction') && (
                        <button
                          type="button"
                          onClick={() => onEditDailyReport(row.report)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-medium"
                        >
                          <Edit size={13} /> Edit
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onAddDailyForDate(row.dateKey)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                    >
                      <Plus size={13} /> Add Day Report
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Monthly Report Submission Form */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-gray-900">
              {existingForMonth ? `Update Monthly Report (${monthTitleLabel})` : `Submit Monthly Report (${monthTitleLabel})`}
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Consolidates your {stats.submittedCount} daily submission(s) for manager review.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAutoFill}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold"
          >
            <Sparkles size={14} /> Auto-Fill from Daily Reports
          </button>
        </div>

        {existingForMonth?.managerFeedback && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              existingForMonth.status === 'Needs Correction'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <p className="font-bold flex items-center gap-1.5">
              <AlertCircle size={14} /> Manager Feedback ({existingForMonth.status}):
            </p>
            <p className="mt-1">{existingForMonth.managerFeedback}</p>
          </div>
        )}

        {feedbackBanner && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
              feedbackBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{feedbackBanner.text}</span>
          </div>
        )}

        <form onSubmit={handleSubmitMonthly} className="space-y-4">
          <div>
            <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
              Monthly Work Completed Summary *
            </label>
            <textarea
              required
              rows={6}
              value={summaryCompleted}
              onChange={(e) => setSummaryCompleted(e.target.value)}
              placeholder="Consolidated summary of work completed across the month..."
              className="w-full p-2.5 border border-gray-200 rounded-lg text-xs sm:text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                Key Achievements / Deliverables
              </label>
              <textarea
                rows={3}
                value={keyAchievements}
                onChange={(e) => setKeyAchievements(e.target.value)}
                placeholder="Major milestones completed this month..."
                className="w-full p-2.5 border border-gray-200 rounded-lg text-xs sm:text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                Pending / Carry Forward Work
              </label>
              <textarea
                rows={3}
                value={pendingWork}
                onChange={(e) => setPendingWork(e.target.value)}
                placeholder="Tasks carrying forward..."
                className="w-full p-2.5 border border-gray-200 rounded-lg text-xs sm:text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                Blockers &amp; Challenges
              </label>
              <textarea
                rows={2}
                value={blockers}
                onChange={(e) => setBlockers(e.target.value)}
                placeholder="Any recurring blockers..."
                className="w-full p-2.5 border border-gray-200 rounded-lg text-xs sm:text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">
                Next Month Plan
              </label>
              <textarea
                rows={2}
                value={nextMonthPlan}
                onChange={(e) => setNextMonthPlan(e.target.value)}
                placeholder="Goals & priorities for next month..."
                className="w-full p-2.5 border border-gray-200 rounded-lg text-xs sm:text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#111111] hover:bg-gray-800 text-white text-sm font-semibold transition disabled:opacity-60"
            >
              <Send size={15} />
              {submitting
                ? 'Submitting...'
                : existingForMonth
                ? 'Update Monthly Report'
                : 'Submit Monthly Report'}
            </button>
          </div>
        </form>
      </div>

      {/* Past Monthly Reports */}
      {monthlyReports.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-gray-900">Submitted Monthly Reports</h3>
          <div className="divide-y divide-gray-100">
            {monthlyReports.map((mr) => (
              <div
                key={mr.key}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-gray-900">{mr.month}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        mr.status === 'Reviewed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : mr.status === 'Needs Correction'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-indigo-100 text-indigo-700'
                      }`}
                    >
                      {mr.status}
                    </span>
                    <span className="text-xs text-gray-500">
                      {mr.dailyReportCount ?? 0} daily report(s) linked
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 line-clamp-1 mt-0.5">{mr.summaryCompleted}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMonth(mr.month)}
                  className="text-xs font-semibold text-indigo-600 hover:underline shrink-0 self-start sm:self-center"
                >
                  Open in Builder →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
