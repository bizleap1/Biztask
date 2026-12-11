import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Mic, MicOff, Loader2 } from 'lucide-react';
import { taskService } from '../services/taskService';
import { userService } from '../services/userService';
import { aiService } from '../services/aiService';
import api from '../services/api';
import { normalizeRole } from '../utils/roles';
import { toDateTimeLocalInput, toIsoFromDateTimeInput } from '../utils/dateTime';
import NotionTasksWorkspace from '../components/NotionTasksWorkspace';
import { DEV_CATEGORIES, MEDIA_CATEGORIES } from '../utils/taskCategories';

export default function Tasks() {
  const [searchParams] = useSearchParams();
  const loggedInUser = JSON.parse(sessionStorage.getItem('user') || '{}');
  const normalizedRole = normalizeRole(loggedInUser?.role || '');
  const isAdminOrSuper = ['SuperAdmin', 'Admin', 'OperationsManager'].includes(normalizedRole);

  const [tasks, setTasks] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: number; name: string }>>([]);
  const [projects, setProjects] = useState<Array<{ id: number; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'live' | 'error' | 'unavailable'>('connecting');

  const initialStatus = searchParams.get('status') || '';
  const initialOverdue = searchParams.get('overdue') === 'true';

  // Full Create / Edit Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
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
    clientVisible: false,
    status: 'Pending',
  });

  const fetchTasks = async () => {
    try {
      setLoading(true);
      const data = await taskService.getTasks();
      setTasks(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch tasks', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchTasks();
    Promise.all([
      userService.getAssignableUsers().catch(() => []),
      userService.getDepartments().catch(() => []),
      api.get('/projects').then((r) => r.data).catch(() => []),
    ]).then(([emps, depts, projs]) => {
      setEmployees(Array.isArray(emps) ? emps : []);
      setDepartments(Array.isArray(depts) ? depts : []);
      setProjects(Array.isArray(projs) ? projs : []);
    });
  }, []);

  useEffect(() => {
    if (!isAdminOrSuper) return;

    let active = true;
    let unsubscribe: (() => void) | undefined;
    let lastSnapshot = '';
    setRealtimeStatus('connecting');

    import('../services/neonRealtime')
      .then(({ neonRealtimeClient: realtimeClient }) => {
        if (!active) return;
        if (!realtimeClient) {
          setRealtimeStatus('unavailable');
          return;
        }

        return api
          .post('/neon/realtime/seal-tasks')
          .then(({ data }) => {
            if (!active) return;

            const subscription = realtimeClient.subscribe(data.sealed);
            unsubscribe = subscription.onChange((snapshot) => {
              if (snapshot.status === 'error') {
                setRealtimeStatus('error');
                console.error('Neon Realtime task subscription failed:', snapshot.error);
                return;
              }
              if (snapshot.status !== 'live' || snapshot.data === undefined) return;

              setRealtimeStatus('live');
              const serialized = JSON.stringify(snapshot.data);
              if (!lastSnapshot) {
                lastSnapshot = serialized;
                return;
              }
              if (serialized !== lastSnapshot) {
                lastSnapshot = serialized;
                void fetchTasks();
              }
            });
          })
          .catch((error) => {
            if (!active) return;
            setRealtimeStatus('error');
            console.error('Failed to initialize Neon Realtime tasks stream:', error);
          });
      })
      .catch((error) => {
        if (!active) return;
        setRealtimeStatus('error');
        console.error('Failed to load Neon Realtime client:', error);
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [isAdminOrSuper]);

  const handleMicClick = async () => {
    if (isRecording) {
      if (mediaRecorder) {
        mediaRecorder.stop();
        mediaRecorder.stream.getTracks().forEach((track) => track.stop());
        setIsRecording(false);
      }
    } else {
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
                  const mediaDept = departments.find((d) => d.name.toLowerCase().includes('media'));
                  if (mediaDept) deptId = String(mediaDept.id);
                }
              }
              return {
                ...prev,
                ...parsedData,
                deadline: parsedData.deadline ? toDateTimeLocalInput(parsedData.deadline) : prev.deadline,
                departmentId: deptId || prev.departmentId,
              };
            });
            setShowAddModal(true);
          } catch (err: any) {
            alert(err.response?.data?.message || 'Failed to parse task from voice.');
          } finally {
            setIsParsingTask(false);
          }
        };

        recorder.start();
        setMediaRecorder(recorder);
        setIsRecording(true);
      } catch (err) {
        console.error('Error accessing microphone', err);
        alert('Could not access microphone. Please allow microphone permissions.');
      }
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...formData,
        projectId: formData.projectId ? Number(formData.projectId) : undefined,
        deadline: toIsoFromDateTimeInput(formData.deadline),
      };
      if (editingTaskId) {
        await taskService.updateTask(editingTaskId, payload);
      } else {
        await taskService.createTask(payload);
      }
      setShowAddModal(false);
      setEditingTaskId(null);
      await fetchTasks();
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
        clientVisible: false,
        status: 'Pending',
      });
    } catch (error: any) {
      alert(error.response?.data?.message || 'Failed to create task');
    }
  };

  const selectedDeptName = departments.find((d) => String(d.id) === String(formData.departmentId))?.name || '';
  const isDevDept = selectedDeptName.toLowerCase().includes('dev');
  const isMediaDept = selectedDeptName.toLowerCase().includes('media');
  const availableCategories = !formData.departmentId
    ? []
    : isDevDept
    ? DEV_CATEGORIES
    : isMediaDept
    ? MEDIA_CATEGORIES
    : [...DEV_CATEGORIES, ...MEDIA_CATEGORIES.filter((c) => c !== 'Other')];
  const availableEmployees = employees.filter(
    (emp) => emp.isActive !== false && (!formData.departmentId || !emp.departmentId || Number(emp.departmentId) === Number(formData.departmentId))
  );

  return (
    <div>
      <NotionTasksWorkspace
        title="Projects & Tasks Overview"
        subtitle="Workspace overview of all active projects, departments, and team deliverables."
        tasks={tasks}
        employees={employees}
        departments={departments}
        projects={projects}
        loading={loading}
        allowCreate
        allowBulkDelete={isAdminOrSuper}
        defaultView="grouped"
        initialStatusFilter={initialStatus}
        initialOverdueOnly={initialOverdue}
        realtimeStatusText={
          isAdminOrSuper
            ? `Task live updates: ${
                realtimeStatus === 'live'
                  ? 'Connected'
                  : realtimeStatus === 'connecting'
                  ? 'Connecting'
                  : realtimeStatus === 'error'
                  ? 'Unavailable'
                  : 'Not configured'
              }`
            : undefined
        }
        onRefresh={fetchTasks}
        onOpenFullCreateModal={(prefill) => {
          setEditingTaskId(null);
          setFormData({
            title: '',
            description: '',
            departmentId: prefill?.departmentId || '',
            projectId: prefill?.projectId || '',
            category: '',
            assignedToId: '',
            priority: 'Medium',
            deadline: '',
            proofRequired: true,
            proofType: '',
            clientVisible: false,
            status: 'Pending',
          });
          setShowAddModal(true);
        }}
        onEditFullTask={(t) => {
          setEditingTaskId(t.id);
          setFormData({
            title: t.title,
            description: t.description || '',
            departmentId: String(t.departmentId || ''),
            projectId: String(t.projectId || ''),
            category: t.category || '',
            assignedToId: String(t.assignedToId || ''),
            priority: t.priority,
            deadline: toDateTimeLocalInput(t.deadline),
            proofRequired: t.proofRequired,
            proofType: t.proofType || '',
            clientVisible: t.clientVisible === true,
            status: t.status,
          });
          setShowAddModal(true);
        }}
        headerActions={
          isAdminOrSuper ? (
            <button
              type="button"
              onClick={handleMicClick}
              disabled={isParsingTask}
              className={`h-9 sm:h-10 px-3 rounded-lg font-medium text-xs sm:text-sm inline-flex items-center gap-1.5 whitespace-nowrap border transition ${
                isRecording
                  ? 'bg-red-50 text-red-600 border-red-200 animate-pulse'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {isParsingTask ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" /> Parsing...
                </>
              ) : isRecording ? (
                <>
                  <MicOff className="w-4 h-4 shrink-0" /> Stop
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 shrink-0" /> Voice Task
                </>
              )}
            </button>
          ) : null
        }
      />

      {/* Full Create / Edit Task Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-900">
                {editingTaskId ? 'Edit Task' : 'Create New Task'}
              </h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-gray-600 text-xl">
                &times;
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              <form id="task-form" onSubmit={handleAddSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
                  <input
                    required
                    type="text"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className="w-full px-3 py-2 border rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Description *</label>
                  <textarea
                    required
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full px-3 py-2 border rounded-md h-24"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Department *</label>
                    <select
                      required
                      value={formData.departmentId}
                      onChange={(e) =>
                        setFormData({ ...formData, departmentId: e.target.value, category: '', assignedToId: '' })
                      }
                      className="w-full px-3 py-2 border rounded-md"
                    >
                      <option value="">Select Department...</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Category *</label>
                    <select
                      required
                      disabled={!formData.departmentId}
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      className="w-full px-3 py-2 border rounded-md"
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Assign To</label>
                    <select
                      disabled={!formData.departmentId}
                      value={formData.assignedToId}
                      onChange={(e) => setFormData({ ...formData, assignedToId: e.target.value })}
                      className="w-full px-3 py-2 border rounded-md"
                    >
                      <option value="">Unassigned</option>
                      {availableEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} ({emp.role})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Deadline (Date &amp; Time) *</label>
                    <input
                      required
                      type="datetime-local"
                      value={formData.deadline}
                      onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                      className="w-full px-3 py-2 border rounded-md"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Priority</label>
                    <select
                      value={formData.priority}
                      onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                      className="w-full px-3 py-2 border rounded-md"
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Proof Type</label>
                    <select
                      value={formData.proofType}
                      onChange={(e) => setFormData({ ...formData, proofType: e.target.value })}
                      className="w-full px-3 py-2 border rounded-md"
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <label className="flex items-center gap-2 text-sm font-medium text-gray-700 mb-1">
                      <input
                        type="checkbox"
                        checked={formData.proofRequired}
                        onChange={(e) => setFormData({ ...formData, proofRequired: e.target.checked })}
                        className="rounded text-[var(--color-brand-black)] focus:ring-gray-300"
                      />
                      Require proof submission
                    </label>
                    <label className="flex items-center gap-2 text-sm font-medium text-gray-700 mb-1">
                      <input
                        type="checkbox"
                        checked={formData.clientVisible}
                        onChange={(e) => setFormData({ ...formData, clientVisible: e.target.checked })}
                        className="rounded text-[var(--color-brand-black)] focus:ring-gray-300"
                      />
                      Share with client
                    </label>
                  </div>
                  {editingTaskId && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
                      <select
                        value={formData.status}
                        onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                        className="w-full px-3 py-2 border rounded-md"
                      >
                        <option value="Pending">Pending</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Submitted">Submitted</option>
                        <option value="Approved">Approved</option>
                        <option value="Rejected">Rejected</option>
                      </select>
                    </div>
                  )}
                </div>
              </form>
            </div>
            <div className="p-6 border-t flex justify-end gap-3 bg-gray-50">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md"
              >
                Cancel
              </button>
              <button type="submit" form="task-form" className="btn-primary py-2 px-4">
                {editingTaskId ? 'Save Changes' : 'Create Task'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
