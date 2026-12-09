import { useState, useEffect } from 'react';
import { Search, Plus, Edit, Eye, UserX, UserCheck, Shield, Trash2, Mail, Copy, Check, ExternalLink, MessageCircle } from 'lucide-react';
import { userService } from '../services/userService';
import api from '../services/api';

const suggestUsername = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');

const buildGmailComposeUrl = (opts: {
  email?: string | null;
  name: string;
  username: string;
  password?: string;
}) => {
  const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : '/login';
  const subject = 'Your BizLeap Account Login Credentials';
  const lines = [
    `Hi ${opts.name},`,
    '',
    'Your BizLeap account is ready. Use the credentials below to sign in:',
    '',
    `Login URL: ${loginUrl}`,
    `Username: ${opts.username}`,
    ...(opts.password ? [`Temporary Password: ${opts.password}`, '', 'Please change your temporary password after your first login.'] : []),
    '',
    'Regards,',
    'BizLeap Admin Team',
  ];
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    su: subject,
    body: lines.join('\n'),
  });
  if (opts.email && opts.email.trim()) {
    params.set('to', opts.email.trim());
  }
  return `https://mail.google.com/mail/?${params.toString()}`;
};

export default function Employees() {
  const [employees, setEmployees] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  
  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [selectedEmp, setSelectedEmp] = useState<any>(null);
  
  // Add/Edit Form State
  const [formData, setFormData] = useState({
    name: '',
    username: '',
    email: '',
    whatsappNumber: '',
    password: '',
    role: '',
    departmentId: '',
    designation: '',
    isActive: true
  });
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [openGmailOnCreate, setOpenGmailOnCreate] = useState(true);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [formError, setFormError] = useState('');
  const [successMsg, setSuccessMsg] = useState<{name: string; username: string; email: string; pass: string} | null>(null);
  const [resetCodeInfo, setResetCodeInfo] = useState<{name: string, code: string, expiresAt: string} | null>(null);

  const loggedInUser = JSON.parse(sessionStorage.getItem('user') || '{}');
  const isSuperAdmin = loggedInUser.role === 'SuperAdmin';
  const canManageUsers = isSuperAdmin || loggedInUser.role === 'Admin';
  const isAdminRole = (role?: string) => ['SuperAdmin', 'Admin', 'OperationsManager'].includes(role || '');

  const fetchData = async () => {
    try {
      setLoading(true);
      const [empData, deptData] = await Promise.all([
        userService.getUsers(),
        userService.getDepartments()
      ]);
      setEmployees(empData);
      setDepartments(deptData);
    } catch (error) {
      console.error('Failed to fetch data', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleGeneratePassword = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
    let pass = '';
    for (let i = 0; i < 10; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setFormData({ ...formData, password: pass });
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const popupWindow = openGmailOnCreate ? window.open('about:blank', '_blank') : null;
    try {
      const created = await userService.createUser(formData);
      const createdCreds = {
        name: created.name || formData.name,
        username: created.username || formData.username,
        email: created.email || formData.email,
        pass: formData.password,
      };
      setSuccessMsg(createdCreds);
      setCopiedCreds(false);
      setShowAddModal(false);
      fetchData();
      if (popupWindow) {
        popupWindow.location.href = buildGmailComposeUrl({
          email: createdCreds.email,
          name: createdCreds.name,
          username: createdCreds.username,
          password: createdCreds.pass,
        });
      }
      // Reset form
      setFormData({ name: '', username: '', email: '', whatsappNumber: '', password: '', role: '', departmentId: '', designation: '', isActive: true });
      setUsernameTouched(false);
    } catch (error: any) {
      if (popupWindow && !popupWindow.closed) {
        popupWindow.close();
      }
      setFormError(error.response?.data?.message || 'Failed to create user');
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    try {
      await userService.updateUser(selectedEmp.id, formData);
      setShowEditModal(false);
      fetchData();
    } catch (error: any) {
      setFormError(error.response?.data?.message || 'Failed to update user');
    }
  };

  const toggleStatus = async (emp: any) => {
    try {
      if (emp.isActive) {
        await userService.deactivateUser(emp.id);
      } else {
        await userService.activateUser(emp.id);
      }
      fetchData();
    } catch (error) {
      console.error('Failed to change status', error);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Are you sure you want to permanently delete this employee? This will also delete any tasks assigned by them.')) return;
    try {
      await userService.deleteUser(id);
      fetchData();
    } catch (error: any) {
      alert(error.response?.data?.message || 'Failed to delete user');
    }
  };

  const openEdit = (emp: any) => {
    setSelectedEmp(emp);
    setFormData({
      name: emp.name,
      username: emp.username || '',
      email: emp.email || '',
      whatsappNumber: emp.whatsappNumber || emp.phone || '',
      password: '', // Do not allow edit here
      role: emp.role,
      departmentId: emp.departmentId || '',
      designation: emp.designation || '',
      isActive: emp.isActive
    });
    setShowEditModal(true);
  };

  const grantReset = async (emp: any) => {
    if (window.confirm(`Are you sure you want to approve password reset for ${emp.name}?`)) {
      try {
        const { data } = await api.patch(`/users/${emp.id}/grant-reset`);
        setResetCodeInfo({
          name: emp.name,
          code: data.resetCode,
          expiresAt: data.expiresAt,
        });
        fetchData();
      } catch (error: any) {
        console.error(error);
        alert(error.response?.data?.message || 'Action failed');
      }
    }
  };

  const openView = (emp: any) => {
    setSelectedEmp(emp);
    setShowViewModal(true);
  };

  const filteredEmployees = employees.filter(emp => {
    const q = search.toLowerCase();
    const matchesSearch = emp.name.toLowerCase().includes(q) || 
                          (emp.username || '').toLowerCase().includes(q) ||
                          (emp.email || '').toLowerCase().includes(q);
    const matchesRole = roleFilter ? emp.role === roleFilter : true;
    const matchesStatus = statusFilter === 'Active' ? emp.isActive === true : 
                          statusFilter === 'Inactive' ? emp.isActive === false : true;
    return matchesSearch && matchesRole && matchesStatus;
  });

  const handleCopyCredentials = async () => {
    if (!successMsg) return;
    const text = `Login URL: ${window.location.origin}/login\nUsername: ${successMsg.username}\nTemporary Password: ${successMsg.pass}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Employee Management</h1>
          <p className="text-gray-500 text-sm mt-1">Manage team members, roles, and access.</p>
        </div>
        <button 
          onClick={() => {
            setFormError('');
            setSuccessMsg(null);
            setUsernameTouched(false);
            setFormData({ name: '', username: '', email: '', whatsappNumber: '', password: '', role: '', departmentId: '', designation: '', isActive: true });
            setShowAddModal(true);
          }}
          className="w-full sm:w-auto justify-center bg-[var(--color-brand-black)] hover:bg-[var(--color-brand-matte)] text-white font-medium py-2.5 sm:py-2 px-5 rounded-full flex items-center gap-2 shadow-md hover:shadow-lg transition-all transform hover:-translate-y-0.5"
        >
          Add Employee <Plus size={20} />
        </button>
      </div>

      {successMsg && (
        <div className="bg-green-50 border-l-4 border-green-500 p-4 rounded-md shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="ml-1">
              <h3 className="text-sm font-semibold text-green-900">
                Employee Created Successfully — {successMsg.name}
              </h3>
              <div className="mt-2 text-sm text-green-800 space-y-0.5">
                <p>Username (Login Credential): <span className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-green-200">{successMsg.username}</span></p>
                <p>Temporary Password: <span className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-green-200">{successMsg.pass}</span></p>
                {successMsg.email && <p>Employee Email: <span className="font-mono text-xs">{successMsg.email}</span></p>}
                <p className="pt-1 font-medium text-red-600 text-xs">Ask the employee to sign in with their username and change their password on first login.</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={buildGmailComposeUrl({
                  email: successMsg.email,
                  name: successMsg.name,
                  username: successMsg.username,
                  password: successMsg.pass,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
              >
                <Mail size={14} /> Open Gmail to Send Credentials <ExternalLink size={12} />
              </a>
              <button
                type="button"
                onClick={handleCopyCredentials}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-green-300 text-green-800 hover:bg-green-100 rounded-lg text-xs font-medium"
              >
                {copiedCreds ? <Check size={14} /> : <Copy size={14} />}
                {copiedCreds ? 'Copied!' : 'Copy Credentials'}
              </button>
              <button
                type="button"
                onClick={() => setSuccessMsg(null)}
                className="px-2 py-1 text-green-700 hover:text-green-900 font-bold text-lg leading-none"
                title="Dismiss"
              >
                &times;
              </button>
            </div>
          </div>
        </div>
      )}

      {resetCodeInfo && (
        <div className="bg-amber-50 border-l-4 border-amber-500 p-4 rounded-md shadow-sm flex items-start justify-between">
          <div className="ml-3">
            <h3 className="text-sm font-medium text-amber-800">Password Reset Approved for {resetCodeInfo.name}</h3>
            <div className="mt-2 text-sm text-amber-700">
              <p>One-time Reset Code: <span className="font-mono font-bold text-base tracking-wider bg-white px-2 py-0.5 rounded border border-amber-200">{resetCodeInfo.code}</span></p>
              <p className="mt-1 text-xs">Share this code securely with the employee. Expires at {new Date(resetCodeInfo.expiresAt).toLocaleString()}.</p>
            </div>
          </div>
          <button onClick={() => setResetCodeInfo(null)} className="text-amber-600 hover:text-amber-800 font-bold text-lg leading-none">&times;</button>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-wrap gap-3 sm:gap-4 items-center">
        <div className="w-full sm:flex-1 sm:min-w-[250px] relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
          <input 
            type="text"
            placeholder="Search by name, username, or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-gray-300"
          />
        </div>
        <select 
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="w-full sm:w-auto border border-gray-300 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-gray-300"
        >
          <option value="">All Roles</option>
          {isSuperAdmin && <option value="SuperAdmin">SuperAdmin</option>}
          {isSuperAdmin && <option value="Admin">Admin</option>}
          <option value="OperationsManager">Operations Manager</option>
          <option value="ProjectManager">Project Manager</option>
          <option value="TeamLead">Team Leader</option>
          <option value="Employee">Employee</option>
          <option value="ClientUser">Client User</option>
          <option value="DevEmployee">DevEmployee</option>
          <option value="MediaEmployee">MediaEmployee</option>
          <option value="Viewer">Viewer</option>
        </select>
        <select 
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full sm:w-auto border border-gray-300 rounded-lg px-4 py-2 focus:outline-none focus:ring-2 focus:ring-gray-300"
        >
          <option value="">All Status</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="px-6 py-8 text-center text-gray-500 text-sm">Loading employees...</div>
        ) : filteredEmployees.length === 0 ? (
          <div className="px-6 py-8 text-center text-gray-500 text-sm">No employees found.</div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[640px]">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="px-6 py-4 text-sm font-semibold text-gray-600">Name</th>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600">Role</th>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600">Designation</th>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600">Status</th>
                <th className="px-6 py-4 text-sm font-semibold text-gray-600 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center text-[var(--color-brand-black)] font-bold">
                          {emp.name.charAt(0)}
                        </div>
                        <div>
                          <p className="font-medium text-gray-900">{emp.name}</p>
                          <p className="text-xs text-gray-500">
                            {emp.username ? <span className="font-mono font-semibold text-indigo-600 mr-2">@{emp.username}</span> : null}
                            {emp.email || (!isAdminRole(emp.role) ? <span className="text-amber-600">No email</span> : null)}
                          </p>
                          {(emp.whatsappNumber || emp.phone || !isAdminRole(emp.role)) && (
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              {emp.whatsappNumber || emp.phone ? (
                                <span className="font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                                  WA: +{emp.whatsappNumber || emp.phone}
                                </span>
                              ) : (
                                <span className="text-amber-600">Phone no. not added</span>
                              )}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
                        {emp.role === 'SuperAdmin' && <Shield size={12} />}
                        {emp.role}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">
                      {emp.designation || '-'}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${emp.isActive ? 'badge-success' : 'badge-danger'}`}>
                        {emp.isActive ? 'Active' : 'Inactive'}
                      </span>
                      {emp.resetPasswordRequested && (
                        <span className="ml-2 inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                          Reset Requested
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right space-x-2">
                      {(emp.whatsappNumber || emp.phone) && (
                        <a
                          href={`https://wa.me/${String(emp.whatsappNumber || emp.phone).replace(/[^\d]/g, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex text-gray-400 hover:text-emerald-600 transition-colors"
                          title={`WhatsApp ${emp.name}`}
                        >
                          <MessageCircle size={18} />
                        </a>
                      )}
                      <a
                        href={buildGmailComposeUrl({
                          email: emp.email,
                          name: emp.name,
                          username: emp.username || emp.email || '',
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex text-gray-400 hover:text-red-600 transition-colors"
                        title="Open Gmail to email employee"
                      >
                        <Mail size={18} />
                      </a>
                      <button onClick={() => openView(emp)} className="text-gray-400 hover:text-[var(--color-brand-black)] transition-colors" title="View">
                        <Eye size={18} />
                      </button>
                      <button onClick={() => openEdit(emp)} className="text-gray-400 hover:text-orange-600 transition-colors" title="Edit">
                        <Edit size={18} />
                      </button>
                      {canManageUsers && emp.id !== loggedInUser.id && (
                        <>
                          <button 
                            onClick={() => toggleStatus(emp)} 
                            className={`text-gray-400 transition-colors p-1 ${emp.isActive ? 'hover:text-red-600' : 'hover:text-green-600'}`}
                            title={emp.isActive ? 'Deactivate' : 'Activate'}
                          >
                            {emp.isActive ? <UserX size={18} /> : <UserCheck size={18} />}
                          </button>
                          {emp.resetPasswordRequested && (
                            <button 
                              onClick={() => grantReset(emp)}
                              className="text-yellow-600 hover:text-yellow-800 transition-colors p-1"
                              title="Approve Password Reset"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
                            </button>
                          )}

                          <button 
                            onClick={() => handleDelete(emp.id)} 
                            className="text-gray-400 hover:text-red-600 transition-colors p-1"
                            title="Delete Permanently"
                          >
                            <Trash2 size={18} />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {/* Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center shrink-0">
              <h3 className="text-lg font-bold text-gray-900">Add New Employee</h3>
              <button onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">&times;</button>
            </div>
            <form onSubmit={handleAddSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
              {formError && <div className="text-red-500 text-sm bg-red-50 p-2 rounded">{formError}</div>}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                <input
                  required
                  type="text"
                  value={formData.name}
                  onChange={e => {
                    const nextName = e.target.value;
                    setFormData(prev => ({
                      ...prev,
                      name: nextName,
                      username: usernameTouched ? prev.username : suggestUsername(nextName),
                    }));
                  }}
                  className="w-full px-3 py-2 border rounded-md"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Username (Login Credential) *</label>
                <input
                  required
                  type="text"
                  value={formData.username}
                  onChange={e => {
                    setUsernameTouched(true);
                    setFormData({ ...formData, username: e.target.value.toLowerCase().replace(/\s+/g, '.') });
                  }}
                  placeholder="e.g. rohan.sharma"
                  className="w-full px-3 py-2 border rounded-md font-mono text-sm"
                />
                <p className="text-[11px] text-gray-500 mt-1">Used to sign in on the Login page instead of email.</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Role *</label>
                <select required value={formData.role} onChange={e => setFormData({...formData, role: e.target.value})} className="w-full px-3 py-2 border rounded-md">
                  <option value="">Select Role...</option>
                  {isSuperAdmin && <option value="Admin">Admin</option>}
                  <option value="OperationsManager">Operations Manager</option>
                  <option value="ProjectManager">Project Manager</option>
                  <option value="TeamLead">Team Leader</option>
                  <option value="Employee">Employee</option>
                  <option value="ClientUser">Client User</option>
                  {isSuperAdmin && <option value="Viewer">Viewer (Legacy)</option>}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
                <select value={formData.departmentId} onChange={e => setFormData({...formData, departmentId: e.target.value})} className="w-full px-3 py-2 border rounded-md">
                  <option value="">No Department (Auto-assign by role)</option>
                  {departments.map(dept => (
                    <option key={dept.id} value={dept.id}>{dept.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Designation</label>
                <input
                  type="text"
                  list="designation-presets"
                  value={formData.designation}
                  onChange={e => setFormData({...formData, designation: e.target.value})}
                  className="w-full px-3 py-2 border rounded-md"
                  placeholder="Select or type (e.g. Social Media Manager)"
                />
                <datalist id="designation-presets">
                  <option value="Social Media Manager" />
                  <option value="Full Stack Developer" />
                  <option value="Ads Expert" />
                  <option value="Dev-Ops" />
                  <option value="Graphic Designer" />
                  <option value="Video Editor" />
                  <option value="Content Writer" />
                </datalist>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-gray-500">
                  <span>Pick <strong>Social Media Manager</strong> to enable Content Calendar.</span>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, designation: 'Social Media Manager' })}
                    className="text-indigo-600 font-semibold hover:underline shrink-0"
                  >
                    Set SMM
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Temporary Password *</label>
                <div className="flex gap-2">
                  <input required type="text" value={formData.password} onChange={e => setFormData({...formData, password: e.target.value})} className="w-full px-3 py-2 border rounded-md" />
                  <button type="button" onClick={handleGeneratePassword} className="px-3 py-2 bg-gray-100 text-sm text-gray-700 rounded-md hover:bg-gray-200">Generate</button>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-gray-700 bg-gray-50 p-2.5 rounded-lg border border-gray-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={openGmailOnCreate}
                  onChange={e => setOpenGmailOnCreate(e.target.checked)}
                  className="rounded border-gray-300"
                />
                <span>Open Gmail automatically after creation to mail credentials</span>
              </label>
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setShowAddModal(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md">Cancel</button>
                <button type="submit" className="btn-primary py-2 px-4">
                  {openGmailOnCreate ? 'Create & Open Gmail' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {showEditModal && selectedEmp && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center shrink-0">
              <h3 className="text-lg font-bold text-gray-900">Edit Employee</h3>
              <button onClick={() => setShowEditModal(false)} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">&times;</button>
            </div>
            <form onSubmit={handleEditSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
              {formError && <div className="text-red-500 text-sm bg-red-50 p-2 rounded">{formError}</div>}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
                <input required type="text" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full px-3 py-2 border rounded-md" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Username</label>
                <input type="text" value={formData.username} onChange={e => setFormData({...formData, username: e.target.value.toLowerCase().replace(/\s+/g, '.')})} className="w-full px-3 py-2 border rounded-md font-mono text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Working Gmail / Email</label>
                <input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} placeholder="employee@gmail.com" className="w-full px-3 py-2 border rounded-md text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Working WhatsApp Number</label>
                <input type="text" value={formData.whatsappNumber} onChange={e => setFormData({...formData, whatsappNumber: e.target.value})} placeholder="e.g. 919876543210" className="w-full px-3 py-2 border rounded-md font-mono text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
                <select required value={formData.role} onChange={e => setFormData({...formData, role: e.target.value})} className="w-full px-3 py-2 border rounded-md" disabled={selectedEmp.id === loggedInUser.id}>
                  {isSuperAdmin && <option value="SuperAdmin">SuperAdmin</option>}
                  {isSuperAdmin && <option value="Admin">Admin</option>}
                  <option value="OperationsManager">Operations Manager</option>
                  <option value="ProjectManager">Project Manager</option>
                  <option value="TeamLead">Team Leader</option>
                  <option value="Employee">Employee</option>
                  <option value="ClientUser">Client User</option>
                  {isSuperAdmin && <option value="Viewer">Viewer (Legacy)</option>}
                </select>
                {selectedEmp.id === loggedInUser.id && <span className="text-xs text-gray-400">You cannot edit your own role</span>}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
                <select value={formData.departmentId} onChange={e => setFormData({...formData, departmentId: e.target.value})} className="w-full px-3 py-2 border rounded-md" disabled={selectedEmp.id === loggedInUser.id && !isSuperAdmin}>
                  <option value="">No Department</option>
                  {departments.map(dept => (
                    <option key={dept.id} value={dept.id}>{dept.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Designation</label>
                <input
                  type="text"
                  list="designation-presets"
                  value={formData.designation}
                  onChange={e => setFormData({...formData, designation: e.target.value})}
                  className="w-full px-3 py-2 border rounded-md"
                  placeholder="Select or type (e.g. Social Media Manager)"
                />
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-gray-500">
                  <span>Pick <strong>Social Media Manager</strong> to enable Content Calendar.</span>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, designation: 'Social Media Manager' })}
                    className="text-indigo-600 font-semibold hover:underline shrink-0"
                  >
                    Set SMM
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Status</label>
                <select value={formData.isActive ? 'true' : 'false'} onChange={e => setFormData({...formData, isActive: e.target.value === 'true'})} className="w-full px-3 py-2 border rounded-md" disabled={selectedEmp.id === loggedInUser.id}>
                  <option value="true">Active</option>
                  <option value="false">Inactive</option>
                </select>
              </div>
              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setShowEditModal(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-md">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-orange-600 text-white rounded-md hover:bg-orange-700">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Modal */}
      {showViewModal && selectedEmp && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm overflow-hidden">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="text-lg font-bold text-gray-900">Employee Details</h3>
              <button onClick={() => setShowViewModal(false)} className="text-gray-400 hover:text-gray-600">&times;</button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-center gap-4 border-b pb-4">
                <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center text-[var(--color-brand-black)] font-bold text-2xl">
                  {selectedEmp.name.charAt(0)}
                </div>
                <div>
                  <h4 className="text-xl font-bold">{selectedEmp.name}</h4>
                  {selectedEmp.username && (
                    <p className="text-xs font-mono font-semibold text-indigo-600">@{selectedEmp.username}</p>
                  )}
                  <p className="text-gray-500 text-sm">{selectedEmp.email}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-gray-500">Role</p>
                  <p className="font-semibold">{selectedEmp.role}</p>
                </div>
                <div>
                  <p className="text-gray-500">Status</p>
                  <p className={`font-semibold ${selectedEmp.isActive ? 'text-green-600' : 'text-red-600'}`}>{selectedEmp.isActive ? 'Active' : 'Inactive'}</p>
                </div>
                <div>
                  <p className="text-gray-500">Designation</p>
                  <p className="font-semibold">{selectedEmp.designation || '-'}</p>
                </div>
                <div>
                  <p className="text-gray-500">WhatsApp Number</p>
                  <p className="font-semibold font-mono text-emerald-700">
                    {selectedEmp.whatsappNumber || selectedEmp.phone
                      ? `+${selectedEmp.whatsappNumber || selectedEmp.phone}`
                      : isAdminRole(selectedEmp.role)
                        ? '—'
                        : 'Phone no. not added'}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500">Joined</p>
                  <p className="font-semibold">{new Date(selectedEmp.createdAt).toLocaleDateString()}</p>
                </div>
              </div>
              {selectedEmp.mustChangePassword && (
                <div className="bg-yellow-50 text-yellow-800 p-3 rounded-md text-xs mt-4 border border-yellow-200">
                  ⚠️ This user has not changed their initial temporary password yet.
                </div>
              )}
            </div>
            <div className="p-4 border-t flex flex-wrap justify-between items-center gap-2">
              <div className="flex items-center gap-2">
                {(selectedEmp.whatsappNumber || selectedEmp.phone) && (
                  <a
                    href={`https://wa.me/${String(selectedEmp.whatsappNumber || selectedEmp.phone).replace(/[^\d]/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-md text-xs font-semibold"
                  >
                    <MessageCircle size={14} /> WhatsApp
                  </a>
                )}
                <a
                  href={buildGmailComposeUrl({
                    email: selectedEmp.email,
                    name: selectedEmp.name,
                    username: selectedEmp.username || selectedEmp.email || '',
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-red-50 text-red-700 hover:bg-red-100 rounded-md text-xs font-semibold"
                >
                  <Mail size={14} /> Open Gmail
                </a>
              </div>
              <button onClick={() => setShowViewModal(false)} className="px-4 py-2 badge-neutral rounded-md hover:bg-gray-200">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
