import { useState, useEffect } from 'react';
import { Settings as SettingsIcon, Save, CheckCircle2, Mail, MessageCircle, Phone, User } from 'lucide-react';
import api from '../services/api';
import { authService } from '../services/authService';

interface SettingItem {
  key: string;
  value: string;
  category: string;
  description?: string | null;
}

export default function Settings() {
  const sessionUser = JSON.parse(sessionStorage.getItem('user') || '{}');
  const isSuperAdmin = sessionUser.role === 'SuperAdmin';

  // Personal Profile & Contact Settings (available to all users at all times)
  const [profileName, setProfileName] = useState<string>(sessionUser.name || '');
  const [profileUsername, setProfileUsername] = useState<string>(sessionUser.username || '');
  const [profileRole, setProfileRole] = useState<string>(sessionUser.role || '');
  const [profileDesignation, setProfileDesignation] = useState<string>(sessionUser.designation || '');
  const [email, setEmail] = useState<string>(sessionUser.email || '');
  const [whatsappNumber, setWhatsappNumber] = useState<string>(sessionUser.whatsappNumber || '');
  const [phone, setPhone] = useState<string>(sessionUser.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  // Organization Settings (SuperAdmin only)
  const [settings, setSettings] = useState<SettingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const loadAll = async () => {
      try {
        const [meData, sysData] = await Promise.all([
          authService.getMe(),
          isSuperAdmin ? api.get('/settings').then(r => r.data) : Promise.resolve([]),
        ]);

        if (meData) {
          setProfileName(meData.name || '');
          setProfileUsername(meData.username || '');
          setProfileRole(meData.role || '');
          setProfileDesignation(meData.designation || '');
          setEmail(meData.email || '');
          setWhatsappNumber(meData.whatsappNumber || '');
          setPhone(meData.phone || '');

          const stored = JSON.parse(sessionStorage.getItem('user') || '{}');
          sessionStorage.setItem(
            'user',
            JSON.stringify({
              ...stored,
              email: meData.email,
              whatsappNumber: meData.whatsappNumber,
              phone: meData.phone,
            })
          );
          window.dispatchEvent(new Event('bizleap-user-updated'));
        }

        if (isSuperAdmin && Array.isArray(sysData)) {
          setSettings(sysData);
        }
      } catch (err: any) {
        setError(err.response?.data?.message || 'Failed to load settings');
      } finally {
        setLoading(false);
      }
    };
    void loadAll();
  }, [isSuperAdmin]);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg('');
    setProfileErr('');
    try {
      const updated = await authService.updateProfile({
        email: email.trim().toLowerCase(),
        whatsappNumber: whatsappNumber.trim(),
        phone: phone.trim() || undefined,
      });

      setEmail(updated.email || '');
      setWhatsappNumber(updated.whatsappNumber || '');
      setPhone(updated.phone || '');

      const stored = JSON.parse(sessionStorage.getItem('user') || '{}');
      sessionStorage.setItem(
        'user',
        JSON.stringify({
          ...stored,
          email: updated.email,
          whatsappNumber: updated.whatsappNumber,
          phone: updated.phone,
        })
      );
      window.dispatchEvent(new Event('bizleap-user-updated'));
      setProfileMsg('Contact details saved and synced with Admin & Team Lead portals.');
    } catch (err: any) {
      setProfileErr(err.response?.data?.message || 'Failed to update contact settings');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChange = (key: string, value: string) => {
    setSettings(prev => prev.map(s => (s.key === key ? { ...s, value } : s)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setError('');
    try {
      const { data } = await api.put('/settings', { settings });
      setSettings(data);
      setSavedMsg('System settings saved successfully.');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to save system settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <span className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></span>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
          <SettingsIcon size={20} />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--color-text-main)]">
            {isSuperAdmin ? 'Settings' : 'Profile & Contact Settings'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--color-text-muted)]">
            Keep your working Gmail and WhatsApp number updated so Admins and Team Leads stay synced in real time.
          </p>
        </div>
      </div>

      {/* Personal Contact Settings (All Roles) */}
      <form onSubmit={handleProfileSave} className="card p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 font-bold text-sm">
              {profileName ? profileName.charAt(0) : <User size={16} />}
            </div>
            <div>
              <h2 className="text-base font-bold text-gray-900">{profileName || 'My Account'}</h2>
              <p className="text-xs text-gray-500">
                {profileUsername ? `@${profileUsername} · ` : ''}
                {profileRole}
                {profileDesignation ? ` · ${profileDesignation}` : ''}
              </p>
            </div>
          </div>
          <span
            className={`text-xs px-2.5 py-1 rounded-full font-medium ${
              whatsappNumber && email
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}
          >
            {whatsappNumber && email ? 'Contact Synced' : 'Contact Incomplete'}
          </span>
        </div>

        {profileMsg && (
          <div className="bg-green-50 border-l-4 border-green-500 p-3.5 rounded-md flex items-center gap-2 text-green-800 text-xs sm:text-sm">
            <CheckCircle2 size={18} className="shrink-0" /> {profileMsg}
          </div>
        )}
        {profileErr && (
          <div className="bg-red-50 border-l-4 border-red-500 p-3.5 rounded-md text-red-700 text-xs sm:text-sm">
            {profileErr}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-sm font-semibold text-gray-800 mb-1">
              Working Gmail / Email *
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="yourname@gmail.com"
                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-800 mb-1">
              Working WhatsApp Number *
            </label>
            <div className="relative">
              <MessageCircle className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-500" size={16} />
              <input
                type="tel"
                required
                value={whatsappNumber}
                onChange={e => setWhatsappNumber(e.target.value)}
                placeholder="e.g. 9876543210 or 919876543210"
                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm font-mono"
              />
            </div>
            <p className="text-[11px] text-gray-500 mt-1">Used automatically in Admin &amp; Team Lead WhatsApp drafts.</p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-800 mb-1">
              Alternate / Calling Phone
            </label>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                type="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="Defaults to WhatsApp number"
                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm font-mono"
              />
            </div>
          </div>
        </div>

        <div className="pt-1 flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="w-full sm:w-auto justify-center btn-primary flex items-center gap-2 py-2.5 px-5 disabled:opacity-70"
          >
            <Save size={16} /> {savingProfile ? 'Saving...' : 'Save Contact Details'}
          </button>
        </div>
      </form>

      {/* Organization System Settings (SuperAdmin only) */}
      {isSuperAdmin && (
        <>
          <div>
            <h2 className="text-lg font-bold text-[var(--color-text-main)]">Organization System Settings</h2>
            <p className="text-xs sm:text-sm text-[var(--color-text-muted)]">
              Configure organization defaults, notification cutoffs, and client rules.
            </p>
          </div>

          {savedMsg && (
            <div className="bg-green-50 border-l-4 border-green-500 p-4 rounded-md flex items-center gap-2 text-green-800 text-sm">
              <CheckCircle2 size={18} /> {savedMsg}
            </div>
          )}
          {error && (
            <div className="bg-red-50 border-l-4 border-red-500 p-4 rounded-md text-red-700 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSave} className="card p-4 sm:p-6 space-y-5">
            {settings.map(item => (
              <div key={item.key} className="border-b border-gray-100 pb-4 last:border-b-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="text-sm font-semibold text-gray-800 font-mono break-all">{item.key}</label>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{item.category}</span>
                </div>
                {item.description && <p className="text-xs text-gray-500 mb-2">{item.description}</p>}
                <input
                  type="text"
                  value={item.value}
                  onChange={e => handleChange(item.key, e.target.value)}
                  className="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
                />
              </div>
            ))}

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto justify-center btn-primary flex items-center gap-2 py-2.5 px-5 disabled:opacity-70"
              >
                <Save size={16} /> {saving ? 'Saving...' : 'Save System Settings'}
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
