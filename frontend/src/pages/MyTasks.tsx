import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { taskService } from '../services/taskService';
import { userService } from '../services/userService';
import api from '../services/api';
import NotionTasksWorkspace from '../components/NotionTasksWorkspace';

export default function MyTasks() {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: number; name: string }>>([]);
  const [projects, setProjects] = useState<Array<{ id: number; name: string }>>([]);
  const [loading, setLoading] = useState(true);

  const fetchMyTasks = useCallback(async () => {
    try {
      setLoading(true);
      const data = await taskService.getMyTasks();
      setTasks(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch my tasks', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchMyTasks();
    Promise.all([
      userService.getAssignableUsers().catch(() => []),
      userService.getDepartments().catch(() => []),
      api.get('/projects').then((r) => r.data).catch(() => []),
    ]).then(([emps, depts, projs]) => {
      setEmployees(Array.isArray(emps) ? emps : []);
      setDepartments(Array.isArray(depts) ? depts : []);
      setProjects(Array.isArray(projs) ? projs : []);
    });
  }, [fetchMyTasks]);

  return (
    <NotionTasksWorkspace
      title="My Tasks"
      subtitle="View, start, and track tasks assigned to you in a Notion-style table or board."
      tasks={tasks}
      employees={employees}
      departments={departments}
      projects={projects}
      loading={loading}
      allowCreate
      allowBulkDelete={false}
      defaultView="grouped"
      onRefresh={fetchMyTasks}
      onOpenFullCreateModal={() => navigate('/assign-task')}
    />
  );
}
