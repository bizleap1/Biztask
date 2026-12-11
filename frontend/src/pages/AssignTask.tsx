import { useCallback, useEffect, useState } from 'react';
import { Mic, MicOff, Loader2, X } from 'lucide-react';
import { taskService } from '../services/taskService';
import { userService } from '../services/userService';
import { aiService } from '../services/aiService';
import api from '../services/api';
import { normalizeRole } from '../utils/roles';
import { toDateTimeLocalInput, toIsoFromDateTimeInput } from '../utils/dateTime';
import NotionTasksWorkspace from '../components/NotionTasksWorkspace';
import { DEV_CATEGORIES, MEDIA_CATEGORIES } from '../utils/taskCategories';

export default function AssignTask() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: number; name: string }>>([]);
  const [projects, setProjects] = useState<Array<{ id: number; name: string }>>([]);
  const [loadingTasks, setLoadingTasks] = useState(true);

  // Full Create/Assign Modal
  const [showDetailedModal, setShowDetailedModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isParsingTask, setIsParsingTask] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    departmentId: '',
    projectId: '',
    category: '',
    assignedToId: '',
    priority: 'Medium',
    deadline: '',
    proofRequired: true,
    proofType: '',
    clientName: '',
    driveLink: '',
    socialMediaPlatform: '',
    postType: '',
    githubRepo: '',
    environment: '',
  });

  const refreshTasks = useCallback(async () => {
    setLoadingTasks(true);
    try {
      const data = await taskService.getTasks();
      setTasks(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to fetch tasks', err);
    } finally {
      setLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    void refreshTasks();
    Promise.all([
      userService.getAssignableUsers().catch(() => []),
      userService.getDepartments().catch(() => []),
      api.get('/projects').then((r) => r.data).catch(() => []),
    ]).then(([empData, deptData, projectData]) => {
      setEmployees(Array.isArray(empData) ? empData : []);
      setDepartments(Array.isArray(deptData) ? deptData : []);
      setProjects(Array.isArray(projectData) ? projectData : []);
    });
  }, [refreshTasks]);

  const handleMicClick = async () => {
    if (isRecording) {
      if (mediaRecorder) {
        mediaRecorder.stop();
        mediaRecorder.stream.getTracks().forEach((track) => track.stop());
        setIsRecording(false);
      }
    } else {
      setError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            noiseSuppression: true,
            echoCancellation: true,
            sampleRate: 48000,
            channelCount: 1,
            autoGainControl: true,
          },
        });
        const recorder = new MediaRecorder(stream);
        const audioChunks: BlobPart[] = [];

        recorder.ondataavailable = (e) => audioChunks.push(e.data);
        recorder.onstop = async () => {
          const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
          setIsParsingTask(true);
          try {
            const parsedData = await aiService.parseTaskFromAudio(audioBlob);
            setFormData((prev) => {
              let deptId = prev.departmentId;
              if (parsedData.category) {
                if (DEV_CATEGORIES.includes(parsedData.category)) {
                  const devDept = departments.find((d) => d.name.toLowerCase().includes('dev'));
                  if (devDept) deptId = String(devDept.id);
                } else if (MEDIA_CATEGORIES.includes(parsedData.category)) {
                  const mediaDept = departments.find(
                    (d) =>
                      d.name.toLowerCase().includes('media') ||
                      d.name.toLowerCase().includes('social')
                  );
                  if (mediaDept) deptId = String(mediaDept.id);
                }
              }
              return {
                ...prev,
                ...parsedData,
                deadline: parsedData.deadline
                  ? toDateTimeLocalInput(parsedData.deadline)
                  : prev.deadline,
                departmentId: deptId || prev.departmentId,
              };
            });
            setShowDetailedModal(true);
          } catch (err: any) {
            setError(err.response?.data?.message || 'Failed to parse task from voice.');
          } finally {
            setIsParsingTask(false);
          }
        };

        recorder.start();
        setMediaRecorder(recorder);
        setIsRecording(true);
      } catch (err) {
        console.error('Error accessing microphone', err);
        setError('Could not access microphone. Please allow microphone permissions.');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await taskService.createTask({
        ...formData,
        deadline: toIsoFromDateTimeInput(formData.deadline),
      });
      setShowDetailedModal(false);
      setFormData({
        title: '',
        description: '',
        departmentId: '',
        projectId: '',
        category: '',
        assignedToId: '',
        priority: 'Medium',
        deadline: '',
        proofRequired: true,
        proofType: '',
        clientName: '',
        driveLink: '',
        socialMediaPlatform: '',
        postType: '',
        githubRepo: '',
        environment: '',
      });
      await refreshTasks();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to assign task.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedDepartment = departments.find((d) => String(d.id) === String(formData.departmentId));
  const selectedDeptName = (selectedDepartment?.name || '').toLowerCase();
  const isDevDept = selectedDeptName.includes('dev') || selectedDeptName.includes('tech') || selectedDeptName.includes('eng');
  const isMediaDept = selectedDeptName.includes('media') || selectedDeptName.includes('social') || selectedDeptName.includes('marketing') || selectedDeptName.includes('content');
  const availableCategories = !formData.departmentId
    ? []
    : isDevDept
    ? DEV_CATEGORIES
    : isMediaDept
    ? MEDIA_CATEGORIES
    : [...DEV_CATEGORIES, ...MEDIA_CATEGORIES.filter((c) => c !== 'Other')];

  const currentUserRole = normalizeRole(JSON.parse(sessionStorage.getItem('user') || '{}').role || '');
  const isEmployeeAssigner = currentUserRole === 'Employee' || currentUserRole === 'SocialMediaManager';
  const isProjectManager = currentUserRole === 'ProjectManager';

  const availableEmployees = employees.filter((emp) => {
    if (!emp.isActive) return false;
    if (formData.departmentId && emp.departmentId && Number(emp.departmentId) !== Number(formData.departmentId)) {
      return false;
    }
    if (isEmployeeAssigner) {
      const empRole = normalizeRole(emp.role || '');
      return empRole === 'Employee' || empRole === 'SocialMediaManager';
    }
    return true;
  });

  return (
    <div>
      <NotionTasksWorkspace
        title="Task Assignment Board"
        subtitle="Create, assign, and manage team tasks directly from the Notion-style grid or board."
        tasks={tasks}
        employees={employees}
        departments={departments}
        projects={projects}
        loading={loadingTasks}
        allowCreate
        allowBulkDelete={false}
        defaultView="grouped"
        onRefresh={refreshTasks}
        onOpenFullCreateModal={(prefill) => {
          setError(null);
          setFormData((prev) => ({
            ...prev,
            departmentId: prefill?.departmentId || '',
            projectId: prefill?.projectId || '',
            category: '',
            assignedToId: '',
          }));
          setShowDetailedModal(true);
        }}
        headerActions={
          <button
            type="button"
            onClick={handleMicClick}
            disabled={isParsingTask}
            className={`h-9 sm:h-10 px-3 rounded-lg font-medium text-xs sm:text-sm inline-flex items-center gap-1.5 border transition ${
              isRecording
                ? 'bg-red-50 text-red-600 border-red-200 animate-pulse'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {isParsingTask ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Parsing...
              </>
            ) : isRecording ? (
              <>
                <MicOff className="w-4 h-4" /> Stop
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" /> Speak Task
              </>
            )}
          </button>
        }
      />

      {/* Detailed / Voice AI Task Assignment Modal */}
      {showDetailedModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Assign Task (Full Details)</h2>
                <p className="text-xs text-gray-500 mt-0.5">Add links, proof requirements, and client context.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailedModal(false)}
                className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500"
              >
                <X size={18} />
              </button>
            </div>

            <form id="assign-detailed-form" onSubmit={handleSubmit} className="p-6 overflow-y-auto flex-1 space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                  {error}
                </div>
              )}

              {isProjectManager && (
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Assigned Project *</label>
                  <select
                    required
                    value={formData.projectId}
                    onChange={(e) => setFormData({ ...formData, projectId: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    <option value="">Select project...</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Task Title *</label>
                <input
                  required
                  type="text"
                  placeholder="E.g., Update homepage banner"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Description *</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Detailed description of the task..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Department *</label>
                  <select
                    required
                    value={formData.departmentId}
                    onChange={(e) =>
                      setFormData({ ...formData, departmentId: e.target.value, category: '', assignedToId: '' })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    <option value="">Select Department...</option>
                    {departments.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Category *</label>
                  <select
                    required
                    disabled={!formData.departmentId}
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white disabled:bg-gray-50"
                  >
                    <option value="">Select Category...</option>
                    {availableCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Assign To *</label>
                  <select
                    required
                    disabled={!formData.departmentId}
                    value={formData.assignedToId}
                    onChange={(e) => setFormData({ ...formData, assignedToId: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white disabled:bg-gray-50"
                  >
                    <option value="">Select Team Member...</option>
                    {availableEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Deadline (Date &amp; Time) *</label>
                  <input
                    required
                    type="datetime-local"
                    value={formData.deadline}
                    onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Priority</label>
                  <select
                    value={formData.priority}
                    onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Proof Type</label>
                  <select
                    value={formData.proofType}
                    onChange={(e) => setFormData({ ...formData, proofType: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                  >
                    <option value="">Any Format</option>
                    <option value="Image">Image</option>
                    <option value="PDF">PDF</option>
                    <option value="Video">Video</option>
                    <option value="Screenshot">Screenshot</option>
                    <option value="GitHub PR">GitHub PR</option>
                    <option value="Website URL">Website URL</option>
                    <option value="Social Media Link">Social Media Link</option>
                  </select>
                </div>
              </div>

              {formData.departmentId && (
                <div className="p-3.5 bg-gray-50 border border-gray-100 rounded-xl space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Client / Project Name</label>
                      <input
                        type="text"
                        value={formData.clientName}
                        onChange={(e) => setFormData({ ...formData, clientName: e.target.value })}
                        placeholder="e.g. Acme Corp"
                        className="w-full px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">Drive Link (Assets)</label>
                      <input
                        type="url"
                        value={formData.driveLink}
                        onChange={(e) => setFormData({ ...formData, driveLink: e.target.value })}
                        placeholder="https://drive.google.com/..."
                        className="w-full px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
                      />
                    </div>
                  </div>
                  {isMediaDept && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        placeholder="Social Platform (Instagram, LinkedIn...)"
                        value={formData.socialMediaPlatform}
                        onChange={(e) => setFormData({ ...formData, socialMediaPlatform: e.target.value })}
                        className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
                      />
                      <input
                        type="text"
                        placeholder="Post Type (Reel, Carousel...)"
                        value={formData.postType}
                        onChange={(e) => setFormData({ ...formData, postType: e.target.value })}
                        className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
                      />
                    </div>
                  )}
                  {isDevDept && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        placeholder="GitHub Repo"
                        value={formData.githubRepo}
                        onChange={(e) => setFormData({ ...formData, githubRepo: e.target.value })}
                        className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
                      />
                      <input
                        type="text"
                        placeholder="Environment (Production, Staging...)"
                        value={formData.environment}
                        onChange={(e) => setFormData({ ...formData, environment: e.target.value })}
                        className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
                      />
                    </div>
                  )}
                </div>
              )}

              <label className="flex items-center gap-2 text-xs sm:text-sm font-medium text-gray-700">
                <input
                  type="checkbox"
                  checked={formData.proofRequired}
                  onChange={(e) => setFormData({ ...formData, proofRequired: e.target.checked })}
                  className="rounded"
                />
                Require proof submission for completion
              </label>
            </form>

            <div className="px-6 py-3.5 border-t border-gray-100 bg-gray-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDetailedModal(false)}
                className="px-4 py-2 rounded-lg border border-gray-300 text-xs sm:text-sm font-medium text-gray-700 hover:bg-gray-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="assign-detailed-form"
                disabled={submitting}
                className="px-5 py-2 rounded-lg bg-[#111111] hover:bg-gray-800 text-white text-xs sm:text-sm font-semibold disabled:opacity-60"
              >
                {submitting ? 'Assigning...' : 'Assign Task'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
