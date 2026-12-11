import { useState, useEffect } from 'react';
import { Eye, Filter, CheckCircle, AlertCircle, MessageSquare, FileText, Trash2, FileSpreadsheet } from 'lucide-react';
import { dailyReportService } from '../services/dailyReportService';

export default function DailyReports() {
  const [activeTab, setActiveTab] = useState<'daily' | 'monthly'>('daily');
  const [reports, setReports] = useState<any[]>([]);
  const [monthlyReports, setMonthlyReports] = useState<any[]>([]);
  const [loadingMonthly, setLoadingMonthly] = useState(false);
  const [selectedMonthly, setSelectedMonthly] = useState<any>(null);
  const [monthlyFeedback, setMonthlyFeedback] = useState('');
  const [reviewingMonthly, setReviewingMonthly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [selectedReport, setSelectedReport] = useState<any>(null);
  const [feedbackType, setFeedbackType] = useState<'review' | 'needs-correction'>('review');
  const [feedback, setFeedback] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Filters
  const [filters, setFilters] = useState({
    status: '',
    startDate: '',
    endDate: ''
  });

  useEffect(() => {
    fetchReports();
  }, [filters]);

  const fetchReports = async () => {
    try {
      const [data, monthly] = await Promise.all([
        dailyReportService.getAllReports(filters),
        dailyReportService.getMonthlyReports({ scope: 'all' }).catch(() => [])
      ]);
      setReports(data);
      setMonthlyReports(Array.isArray(monthly) ? monthly : []);
    } catch (error) {
      console.error('Failed to fetch reports', error);
    } finally {
      setLoading(false);
    }
  };

  const handleReviewMonthly = async (key: string, status: 'Reviewed' | 'Needs Correction') => {
    if (status === 'Needs Correction' && !monthlyFeedback.trim()) {
      alert('Please enter feedback when requesting corrections.');
      return;
    }
    setReviewingMonthly(true);
    try {
      setLoadingMonthly(true);
      await dailyReportService.reviewMonthlyReport(key, status, monthlyFeedback);
      const updated = await dailyReportService.getMonthlyReports({ scope: 'all' }).catch(() => []);
      setMonthlyReports(Array.isArray(updated) ? updated : []);
      setSelectedMonthly(null);
      setMonthlyFeedback('');
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Unable to update monthly report status.');
    } finally {
      setReviewingMonthly(false);
      setLoadingMonthly(false);
    }
  };

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(reports.map(r => r.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectRow = (id: number) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
  };

  const handleDeleteSelected = async () => {
    if (!window.confirm(`Are you sure you want to delete ${selectedIds.length} reports?`)) return;
    try {
      await dailyReportService.bulkDeleteReports(selectedIds);
      setSelectedIds([]);
      fetchReports();
    } catch (error) {
      console.error('Failed to delete reports', error);
    }
  };

  const handleClearAll = async () => {
    if (!window.confirm('Are you sure you want to delete all currently visible reports?')) return;
    const ids = reports.map(r => r.id);
    try {
      await dailyReportService.bulkDeleteReports(ids);
      setSelectedIds([]);
      fetchReports();
    } catch (error) {
      console.error('Failed to clear reports', error);
    }
  };

  const handleDeleteSingle = async (id: number) => {
    if (!window.confirm('Are you sure you want to delete this report?')) return;
    try {
      await dailyReportService.deleteReport(id);
      fetchReports();
    } catch (error) {
      console.error('Failed to delete report', error);
    }
  };

  const openViewModal = (report: any) => {
    setSelectedReport(report);
    setShowViewModal(true);
  };

  const openFeedbackModal = (report: any, type: 'review' | 'needs-correction') => {
    setShowViewModal(false);
    setSelectedReport(report);
    setFeedbackType(type);
    setFeedback('');
    setShowFeedbackModal(true);
  };

  const submitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (feedbackType === 'review') {
        await dailyReportService.reviewReport(selectedReport.id, feedback);
      } else {
        await dailyReportService.markNeedsCorrection(selectedReport.id, feedback);
      }
      setShowFeedbackModal(false);
      setSelectedReport(null);
      fetchReports();
    } catch (error: any) {
      alert(error.response?.data?.message || 'Failed to submit feedback');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Submitted': return 'badge-info';
      case 'Reviewed': return 'bg-green-100 text-green-800';
      case 'Needs Correction': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  // Stats
  const today = new Date().toISOString().split('T')[0];
  const todaysReports = reports.filter(r => r.reportDate.startsWith(today));
  const pendingReview = reports.filter(r => r.status === 'Submitted');
  const needsCorrection = reports.filter(r => r.status === 'Needs Correction');

  if (loading) return <div className="p-8 text-center">Loading...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Team Reports</h1>
          <p className="text-gray-500 mt-1">Review and manage employee daily and monthly reports.</p>
        </div>
        <div className="inline-flex rounded-xl border border-gray-200 bg-white p-1 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('daily')}
            className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
              activeTab === 'daily' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Daily Reports ({reports.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('monthly')}
            className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition inline-flex items-center gap-1.5 ${
              activeTab === 'monthly' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <FileSpreadsheet size={14} /> Monthly Reports ({monthlyReports.length})
          </button>
        </div>
      </div>

      {activeTab === 'monthly' ? (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          {loadingMonthly ? (
            <div className="p-8 text-center text-sm text-gray-500">Loading monthly reports...</div>
          ) : monthlyReports.length === 0 ? (
            <div className="p-8 text-center text-sm text-gray-500">
              No monthly reports submitted yet.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {monthlyReports.map((mr) => (
                <div key={mr.key} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-gray-50/70">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-gray-900">
                        {mr.user?.name || `Employee #${mr.userId}`}
                      </span>
                      <span className="text-xs text-gray-500">
                        {mr.user?.department?.name || mr.user?.designation || mr.user?.role || ''}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 text-xs font-semibold">
                        {mr.month}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${getStatusColor(mr.status)}`}>
                        {mr.status}
                      </span>
                      <span className="text-xs text-indigo-600 font-medium">
                        {mr.dailyReportCount ?? 0} daily report(s) linked
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-gray-600 line-clamp-2 whitespace-pre-line">
                      {mr.summaryCompleted}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMonthly(mr);
                      setMonthlyFeedback(mr.managerFeedback || '');
                    }}
                    className="px-3.5 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold shrink-0 self-start sm:self-center"
                  >
                    Inspect &amp; Review
                  </button>
                </div>
              ))}
            </div>
          )}

          {selectedMonthly && (
            <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
                <div className="p-5 border-b border-gray-100 flex justify-between items-center">
                  <div>
                    <h2 className="text-lg font-bold text-gray-900">
                      Monthly Report — {selectedMonthly.user?.name || `User #${selectedMonthly.userId}`} ({selectedMonthly.month})
                    </h2>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {selectedMonthly.dailyReportCount ?? 0} daily report(s) aggregated
                    </p>
                  </div>
                  <button type="button" onClick={() => setSelectedMonthly(null)} className="text-gray-400 hover:text-gray-600 text-xl">
                    ×
                  </button>
                </div>
                <div className="p-5 overflow-y-auto space-y-4 text-sm">
                  <div>
                    <h4 className="font-semibold text-gray-700 mb-1">Work Completed Summary</h4>
                    <div className="p-3 rounded-lg bg-gray-50 border border-gray-100 whitespace-pre-line text-xs sm:text-sm text-gray-800">
                      {selectedMonthly.summaryCompleted}
                    </div>
                  </div>
                  {selectedMonthly.keyAchievements && (
                    <div>
                      <h4 className="font-semibold text-gray-700 mb-1">Key Achievements</h4>
                      <p className="p-3 rounded-lg bg-emerald-50/50 border border-emerald-100 whitespace-pre-line text-xs sm:text-sm text-gray-800">
                        {selectedMonthly.keyAchievements}
                      </p>
                    </div>
                  )}
                  {selectedMonthly.pendingWork && (
                    <div>
                      <h4 className="font-semibold text-gray-700 mb-1">Pending / Carry Forward</h4>
                      <p className="p-3 rounded-lg bg-gray-50 border border-gray-100 whitespace-pre-line text-xs sm:text-sm text-gray-800">
                        {selectedMonthly.pendingWork}
                      </p>
                    </div>
                  )}
                  {selectedMonthly.nextMonthPlan && (
                    <div>
                      <h4 className="font-semibold text-gray-700 mb-1">Next Month Plan</h4>
                      <p className="p-3 rounded-lg bg-indigo-50/50 border border-indigo-100 whitespace-pre-line text-xs sm:text-sm text-gray-800">
                        {selectedMonthly.nextMonthPlan}
                      </p>
                    </div>
                  )}

                  <div className="pt-2 border-t border-gray-100 space-y-2">
                    <label className="block text-xs font-semibold text-gray-700">
                      Manager Feedback (optional for approval, required for correction)
                    </label>
                    <textarea
                      rows={2}
                      value={monthlyFeedback}
                      onChange={(e) => setMonthlyFeedback(e.target.value)}
                      placeholder="Write review feedback..."
                      className="w-full p-2.5 border border-gray-200 rounded-lg text-xs sm:text-sm"
                    />
                    <div className="flex flex-wrap justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={reviewingMonthly}
                        onClick={() => void handleReviewMonthly(selectedMonthly.key, 'Needs Correction')}
                        className="px-4 py-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold"
                      >
                        Needs Correction
                      </button>
                      <button
                        type="button"
                        disabled={reviewingMonthly}
                        onClick={() => void handleReviewMonthly(selectedMonthly.key, 'Reviewed')}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        Approve / Mark Reviewed
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-6">
        <div className="bg-white p-3.5 sm:p-6 rounded-xl border border-gray-100 shadow-sm flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-medium text-gray-500 mb-1 truncate">Total Reports</p>
            <p className="text-2xl sm:text-3xl font-bold text-gray-900">{reports.length}</p>
          </div>
          <div className="bg-indigo-50 text-indigo-600 p-2 sm:p-3 rounded-lg shrink-0">
            <FileText size={20} className="sm:w-6 sm:h-6" />
          </div>
        </div>
        
        <div className="bg-white p-3.5 sm:p-6 rounded-xl border border-gray-100 shadow-sm flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-medium text-gray-500 mb-1 truncate">Today&apos;s Reports</p>
            <p className="text-2xl sm:text-3xl font-bold text-[var(--color-brand-black)]">{todaysReports.length}</p>
          </div>
          <div className="bg-gray-50 text-[var(--color-brand-black)] p-2 sm:p-3 rounded-lg shrink-0">
            <CheckCircle size={20} className="sm:w-6 sm:h-6" />
          </div>
        </div>
        
        <div className="bg-white p-3.5 sm:p-6 rounded-xl border border-gray-100 shadow-sm flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-medium text-gray-500 mb-1 truncate">Pending Review</p>
            <p className="text-2xl sm:text-3xl font-bold text-yellow-600">{pendingReview.length}</p>
          </div>
          <div className="bg-yellow-50 text-yellow-600 p-2 sm:p-3 rounded-lg shrink-0">
            <Eye size={20} className="sm:w-6 sm:h-6" />
          </div>
        </div>
        
        <div className="bg-white p-3.5 sm:p-6 rounded-xl border border-gray-100 shadow-sm flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-medium text-gray-500 mb-1 truncate">Needs Correction</p>
            <p className="text-2xl sm:text-3xl font-bold text-red-600">{needsCorrection.length}</p>
          </div>
          <div className="bg-red-50 text-red-600 p-2 sm:p-3 rounded-lg shrink-0">
            <AlertCircle size={20} className="sm:w-6 sm:h-6" />
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-wrap gap-3 sm:gap-4 items-center">
        <Filter className="text-gray-400 hidden sm:block shrink-0" />
        <select 
          className="w-full sm:w-auto p-2 border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
          value={filters.status}
          onChange={(e) => setFilters({...filters, status: e.target.value})}
        >
          <option value="">All Status</option>
          <option value="Submitted">Submitted (Pending Review)</option>
          <option value="Reviewed">Reviewed</option>
          <option value="Needs Correction">Needs Correction</option>
        </select>

        <div className="w-full sm:w-auto flex items-center gap-2">
          <input 
            type="date"
            className="flex-1 sm:w-auto p-2 border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 text-gray-600 text-sm"
            value={filters.startDate}
            onChange={(e) => setFilters({...filters, startDate: e.target.value})}
          />
          <span className="text-gray-400 text-sm shrink-0">to</span>
          <input 
            type="date"
            className="flex-1 sm:w-auto p-2 border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 text-gray-600 text-sm"
            value={filters.endDate}
            onChange={(e) => setFilters({...filters, endDate: e.target.value})}
          />
        </div>
      </div>

      {/* Bulk Actions */}
      {(selectedIds.length > 0 || reports.length > 0) && (
        <div className="flex flex-wrap justify-end gap-2 sm:gap-3 mb-2">
          {selectedIds.length > 0 && (
            <button
              onClick={handleDeleteSelected}
              className="px-4 py-2 bg-red-50 text-red-600 rounded-lg text-sm font-medium hover:bg-red-100 transition-colors flex items-center gap-2"
            >
              <Trash2 size={16} /> Delete Selected ({selectedIds.length})
            </button>
          )}
          {reports.length > 0 && (
            <button
              onClick={handleClearAll}
              className="px-4 py-2 border border-red-200 text-red-600 rounded-lg text-sm font-medium hover:bg-red-50 transition-colors flex items-center gap-2"
            >
              <Trash2 size={16} /> Clear All
            </button>
          )}
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {reports.length === 0 ? (
          <div className="p-8 text-center text-gray-500 text-sm">
            No reports found matching your filters.
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="bg-gray-50/50 border-b border-gray-100 text-gray-500 text-sm">
                <th className="p-4 font-medium w-12">
                  <input type="checkbox" checked={selectedIds.length === reports.length && reports.length > 0} onChange={handleSelectAll} className="rounded border-gray-300" />
                </th>
                <th className="p-4 font-medium">Employee</th>
                <th className="p-4 font-medium">Department</th>
                <th className="p-4 font-medium">Report Date</th>
                <th className="p-4 font-medium">Work Completed Summary</th>
                <th className="p-4 font-medium">Status</th>
                <th className="p-4 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {reports.map(report => (
                  <tr key={report.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="p-4">
                      <input type="checkbox" checked={selectedIds.includes(report.id)} onChange={() => handleSelectRow(report.id)} className="rounded border-gray-300" />
                    </td>
                    <td className="p-4 text-gray-900 font-medium">
                      <div>
                        {report.user.name}
                        <p className="text-xs text-gray-500 font-normal">{report.user.role}</p>
                      </div>
                    </td>
                    <td className="p-4 text-gray-600">
                      {report.department.name}
                    </td>
                    <td className="p-4 text-gray-900 font-medium">
                      {new Date(report.reportDate).toLocaleDateString()}
                    </td>
                    <td className="p-4 text-gray-600 truncate max-w-xs">
                      {report.workCompleted}
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(report.status)}`}>
                        {report.status}
                      </span>
                    </td>
                    <td className="p-4 flex gap-2">
                      <button 
                        onClick={() => openViewModal(report)}
                        className="text-gray-400 hover:text-indigo-600 transition-colors p-1"
                        title="View Details"
                      >
                        <Eye size={18} />
                      </button>
                      {report.status === 'Submitted' && (
                        <>
                          <button 
                            onClick={() => openFeedbackModal(report, 'review')}
                            className="text-gray-400 hover:text-green-600 transition-colors p-1"
                            title="Mark as Reviewed"
                          >
                            <CheckCircle size={18} />
                          </button>
                          <button 
                            onClick={() => openFeedbackModal(report, 'needs-correction')}
                            className="text-gray-400 hover:text-red-600 transition-colors p-1"
                            title="Needs Correction"
                          >
                            <AlertCircle size={18} />
                          </button>
                        </>
                      )}
                      <button 
                        onClick={() => handleDeleteSingle(report.id)}
                        className="text-gray-400 hover:text-red-600 transition-colors p-1"
                        title="Delete Report"
                      >
                        <Trash2 size={18} />
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        )}
      </div>
        </>
      )}

      {/* View Modal */}
      {showViewModal && selectedReport && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center">
              <h2 className="text-xl font-bold text-gray-900">
                Daily Report: {selectedReport.user.name}
              </h2>
              <button onClick={() => setShowViewModal(false)} className="text-gray-400 hover:text-gray-600">×</button>
            </div>
            
            <div className="p-6 overflow-y-auto space-y-6">
              <div className="flex justify-between items-center border-b border-gray-100 pb-4">
                <div>
                  <p className="text-sm text-gray-500 font-medium uppercase tracking-wider">Date</p>
                  <p className="text-gray-900 font-medium">{new Date(selectedReport.reportDate).toLocaleDateString()}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500 font-medium uppercase tracking-wider">Department</p>
                  <p className="text-gray-900 font-medium">{selectedReport.department.name}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500 font-medium uppercase tracking-wider">Status</p>
                  <span className={`inline-block px-2 py-1 mt-1 rounded-full text-xs font-medium ${getStatusColor(selectedReport.status)}`}>
                    {selectedReport.status}
                  </span>
                </div>
                <div>
                  <p className="text-sm text-gray-500 font-medium uppercase tracking-wider">Monthly Submission Rate</p>
                  <span className="inline-block px-2 py-1 mt-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700">
                    {selectedReport.user?.reportSubmissionRate !== undefined ? `${selectedReport.user.reportSubmissionRate}%` : 'N/A'}
                  </span>
                </div>
              </div>

              {selectedReport.managerFeedback && (
                <div className={`p-4 rounded-lg ${selectedReport.status === 'Needs Correction' ? 'bg-red-50 text-red-800 border border-red-100' : 'bg-gray-50 text-gray-800 border border-gray-200'}`}>
                  <h3 className="font-bold flex items-center gap-2 mb-1"><MessageSquare size={16} /> Previous Feedback</h3>
                  <p className="text-sm">{selectedReport.managerFeedback}</p>
                  {selectedReport.reviewedBy && (
                    <p className="text-xs mt-2 opacity-75">By {selectedReport.reviewedBy.name}</p>
                  )}
                </div>
              )}

              <div>
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-2">Work Completed</h3>
                <div className="bg-gray-50 p-4 rounded-lg text-gray-800 whitespace-pre-wrap border border-gray-100">
                  {selectedReport.workCompleted}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-2">Pending Work</h3>
                  <div className="bg-gray-50 p-4 rounded-lg text-gray-800 whitespace-pre-wrap h-full border border-gray-100">
                    {selectedReport.pendingWork}
                  </div>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-2">Tomorrow's Plan</h3>
                  <div className="bg-gray-50 p-4 rounded-lg text-gray-800 whitespace-pre-wrap h-full border border-gray-100">
                    {selectedReport.tomorrowPlan}
                  </div>
                </div>
              </div>

              {selectedReport.blockers && (
                <div>
                  <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-2">Blockers / Issues</h3>
                  <div className="bg-red-50 p-4 rounded-lg text-red-800 whitespace-pre-wrap border border-red-100">
                    {selectedReport.blockers}
                  </div>
                </div>
              )}

              {selectedReport.attachments && (
                <div>
                  <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-2">Attachments</h3>
                  <div className="flex flex-col gap-1">
                    {(() => {
                      try {
                        const urls = JSON.parse(selectedReport.attachments);
                        if (Array.isArray(urls)) {
                          return urls.map((u: string, i: number) => (
                            <a
                              key={i}
                              href={u}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-2 text-indigo-600 hover:text-indigo-800"
                            >
                              View Attached Proof {i + 1} ↗
                            </a>
                          ));
                        }
                      } catch (e) {
                        // Fallback for single URL string
                      }
                      return (
                        <a
                          href={selectedReport.attachments}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 text-indigo-600 hover:text-indigo-800"
                        >
                          View Attached Proof ↗
                        </a>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
            
            <div className="p-6 border-t border-gray-100 flex justify-end gap-3 bg-gray-50 rounded-b-xl">
              <button 
                onClick={() => setShowViewModal(false)}
                className="bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 px-4 py-2 rounded-lg font-medium transition-colors"
              >
                Close
              </button>
              {selectedReport.status === 'Submitted' && (
                <>
                  <button 
                    onClick={() => openFeedbackModal(selectedReport, 'needs-correction')}
                    className="bg-red-50 text-red-600 hover:bg-red-100 border border-red-100 px-4 py-2 rounded-lg font-medium transition-colors"
                  >
                    Needs Correction
                  </button>
                  <button 
                    onClick={() => openFeedbackModal(selectedReport, 'review')}
                    className="bg-green-600 text-white hover:bg-green-700 px-4 py-2 rounded-lg font-medium transition-colors"
                  >
                    Mark Reviewed
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Feedback Modal */}
      {showFeedbackModal && selectedReport && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center">
              <h2 className={`text-xl font-bold ${feedbackType === 'needs-correction' ? 'text-red-600' : 'text-green-600'}`}>
                {feedbackType === 'needs-correction' ? 'Request Correction' : 'Approve & Review'}
              </h2>
              <button onClick={() => setShowFeedbackModal(false)} className="text-gray-400 hover:text-gray-600">×</button>
            </div>
            <form onSubmit={submitFeedback}>
              <div className="p-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {feedbackType === 'needs-correction' ? 'Correction Feedback (Required)' : 'Feedback (Optional)'}
                </label>
                <textarea
                  required={feedbackType === 'needs-correction'}
                  rows={4}
                  className="w-full p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
                  value={feedback}
                  onChange={e => setFeedback(e.target.value)}
                  placeholder={feedbackType === 'needs-correction' ? "Explain what needs to be fixed..." : "Great job!"}
                />
              </div>
              <div className="p-6 border-t border-gray-100 flex justify-end gap-3 bg-gray-50 rounded-b-xl">
                <button 
                  type="button"
                  onClick={() => setShowFeedbackModal(false)}
                  className="text-gray-600 hover:text-gray-900 font-medium"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className={`${feedbackType === 'needs-correction' ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'} text-white px-4 py-2 rounded-lg font-medium transition-colors`}
                >
                  Submit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
