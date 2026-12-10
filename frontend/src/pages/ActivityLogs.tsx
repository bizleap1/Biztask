import { useState, useEffect, useCallback } from 'react';
import { Activity, Search, FileText, RefreshCw, Clock } from 'lucide-react';
import { activityLogService } from '../services/activityLogService';

interface LoginActivityRow {
  id: number;
  userId: number;
  createdAt: string;
  user?: {
    id: number;
    name: string;
    username?: string | null;
    role: string;
  } | null;
}

const formatLoginIst = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

export default function ActivityLogs() {
  const [logs, setLogs] = useState<LoginActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const fetchLogs = useCallback(async (searchTerm = '') => {
    try {
      setLoading(true);
      const params: Record<string, string | number> = { limit: 100 };
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const data = await activityLogService.getActivityLogs(params);
      setLogs(Array.isArray(data?.logs) ? data.logs : []);
    } catch (error) {
      console.error('Error fetching activity logs:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchLogs(search);
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Activity className="text-[var(--color-brand-black)]" /> Login Activity Logs
          </h1>
          <p className="text-gray-500 text-xs sm:text-sm mt-1">
            Records who logged in and when (IST). Shows active 1-month history (auto-flushed monthly).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchLogs(search)}
          className="h-10 sm:h-auto w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-gray-200 text-xs sm:text-sm font-medium text-gray-700 hover:bg-gray-50 transition whitespace-nowrap"
        >
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      <form
        onSubmit={handleSearch}
        className="bg-white p-3.5 sm:p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col sm:flex-row gap-2.5 sm:gap-3 items-stretch sm:items-center"
      >
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
          <input
            type="text"
            placeholder="Search by employee name or username..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gray-300 text-sm"
          />
        </div>
        <button
          type="submit"
          className="h-10 sm:h-auto px-4 py-2 rounded-lg bg-gray-900 text-white text-xs sm:text-sm font-medium hover:bg-gray-800 transition whitespace-nowrap"
        >
          Search
        </button>
      </form>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="px-6 py-8 text-center text-gray-500 text-sm">Loading login logs...</div>
        ) : logs.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <div className="flex flex-col items-center justify-center">
              <FileText className="text-gray-300 mb-3" size={32} />
              <p className="text-gray-500 font-medium text-sm">No login records found</p>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile view */}
            <div className="md:hidden divide-y divide-gray-100">
              {logs.map((log) => (
                <div key={log.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-[var(--color-brand-black)] text-xs font-bold shrink-0">
                      {log.user?.name?.charAt(0) || '?'}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">
                        {log.user?.name || 'Unknown User'}
                      </p>
                      <p className="text-xs text-gray-500 truncate">
                        {log.user?.username ? `@${log.user.username} · ` : ''}
                        {log.user?.role || ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-700 bg-gray-50 border border-gray-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
                      <Clock size={12} className="text-gray-400" />
                      {formatLoginIst(log.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop view */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="px-6 py-3.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                      Who Logged In
                    </th>
                    <th className="px-6 py-3.5 text-xs font-semibold uppercase tracking-wider text-gray-600">
                      Login Date &amp; Time (IST)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-[var(--color-brand-black)] text-xs font-bold shrink-0">
                            {log.user?.name?.charAt(0) || '?'}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-gray-900">
                              {log.user?.name || 'Unknown User'}
                            </p>
                            <p className="text-xs text-gray-500">
                              {log.user?.username ? `@${log.user.username} · ` : ''}
                              {log.user?.role || ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-700 whitespace-nowrap">
                        {formatLoginIst(log.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
