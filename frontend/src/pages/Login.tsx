import { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { getRoleHome, normalizeRole } from '../utils/roles';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [forgotMode, setForgotMode] = useState<'request'|'reset'>('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotResetCode, setForgotResetCode] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotMsg, setForgotMsg] = useState('');

  useEffect(() => {
    // Pre-warm backend + Neon DB pool and prefetch post-login bundles while user types
    api.get('/ready').catch(() => api.get('/health').catch(() => {}));
    void import('../components/Layout');
    void import('./Dashboard');
  }, []);

  const handleForgotSubmit = async () => {
    setForgotMsg('');
    setForgotLoading(true);
    try {
      if (forgotMode === 'request') {
        const response = await api.post('/auth/request-reset', { email: forgotEmail });
        if (response.data.alreadyGranted) {
          setForgotMode('reset');
          setForgotMsg('You already have permission. Please set your new password below.');
        } else {
          setForgotMsg('Success! Password reset request sent to admin.');
        }
      } else {
        if (!forgotResetCode.trim() || !forgotNewPassword) {
          setForgotMsg('Please enter both the reset code and a new password.');
          setForgotLoading(false);
          return;
        }
        await api.post('/auth/execute-reset', { email: forgotEmail, resetCode: forgotResetCode.trim(), newPassword: forgotNewPassword });
        setForgotMsg('Success! Password updated. You can now login.');
        setTimeout(() => {
          setShowForgotModal(false);
          setForgotMode('request');
          setForgotEmail('');
          setForgotResetCode('');
          setForgotNewPassword('');
          setForgotMsg('');
        }, 2000);
      }
    } catch (err: any) {
      setForgotMsg(err.response?.data?.message || 'Action failed.');
    } finally {
      setForgotLoading(false);
    }
  };

  const performLogin = async (loginUsername: string, loginPass: string) => {
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', {
        username: loginUsername.trim(),
        password: loginPass
      });
      
      const normalizedRole = normalizeRole(data.role);
      sessionStorage.setItem('user', JSON.stringify({
        id: data.id,
        name: data.name,
        username: data.username,
        email: data.email,
        phone: data.phone,
        whatsappNumber: data.whatsappNumber,
        role: normalizedRole,
        departmentId: data.departmentId,
        designation: data.designation,
        status: data.status,
        mustChangePassword: data.mustChangePassword,
        token: data.token
      }));
      
      if (data.mustChangePassword) {
        navigate('/change-password');
      } else {
        // Kick off dashboard API calls before React mounts the destination view (deduped in api.ts)
        const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
        if (['SuperAdmin', 'Admin'].includes(normalizedRole)) {
          void api.get('/dashboard/admin').catch(() => {});
          void api.get('/attendance', { params: { date: todayIst } }).catch(() => {});
        } else if (normalizedRole === 'OperationsManager') {
          void api.get('/dashboard/manager').catch(() => {});
        } else if (normalizedRole === 'Employee' || normalizedRole === 'SocialMediaManager') {
          void api.get('/dashboard/employee').catch(() => {});
        }
        navigate(getRoleHome(data.role));
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to login');
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(username, password);
  };

  return (
    <div
      style={{ fontFamily: "'Outfit', Inter, ui-sans-serif, system-ui, sans-serif" }}
      className="min-h-[100dvh] bg-white text-[#111111] flex flex-col justify-between py-8 px-5 sm:px-8 relative overflow-hidden"
    >
      {/* Clean White Backdrop with Subtle BizLeap Gold & Charcoal Geometric Rings */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none fixed inset-0 w-full h-full z-0"
      >
        <defs>
          <radialGradient id="bizleap-light-glow" cx="28%" cy="40%" r="72%">
            <stop offset="0%" stopColor="#FEFCE8" stopOpacity="0.45" />
            <stop offset="55%" stopColor="#FAFAFA" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
          </radialGradient>
          <linearGradient id="ring-bizleap-gold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FACC15" stopOpacity="0.4" />
            <stop offset="55%" stopColor="#EAB308" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#E5E7EB" stopOpacity="0.14" />
          </linearGradient>
          <linearGradient id="ring-bizleap-dark" x1="20%" y1="100%" x2="90%" y2="0%">
            <stop offset="0%" stopColor="#111111" stopOpacity="0.1" />
            <stop offset="65%" stopColor="#52525B" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#E5E7EB" stopOpacity="0.06" />
          </linearGradient>
        </defs>
        <rect width="1440" height="900" fill="url(#bizleap-light-glow)" />
        <circle cx="710" cy="430" r="680" fill="none" stroke="rgba(17,17,17,0.045)" strokeWidth="2" />
        <circle cx="720" cy="410" r="590" fill="none" stroke="url(#ring-bizleap-gold)" strokeWidth="2.2" />
        <circle cx="745" cy="460" r="500" fill="none" stroke="url(#ring-bizleap-dark)" strokeWidth="1.8" />
        <circle cx="810" cy="390" r="415" fill="none" stroke="rgba(234,179,8,0.14)" strokeWidth="1.5" />
      </svg>

      {/* Top spacer for balanced vertical alignment */}
      <div className="hidden sm:block h-2" aria-hidden="true" />

      {/* Main Split Workspace Layout */}
      <div className="relative z-10 w-full max-w-5xl mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
        {/* Left Hero Column: Transparent BizLeap Logo + 2-Line Headline */}
        <div className="lg:col-span-6 text-center lg:text-left space-y-5">
          {/* Transparent-background BizLeap Logo matching official brand mark */}
          <div className="inline-flex items-center justify-center lg:justify-start gap-2 select-none" aria-label="BizLeap">
            <svg className="h-9 sm:h-10 w-auto shrink-0" viewBox="0 0 60 44" fill="none" xmlns="http://www.w3.org/2000/svg">
              {/* 4 ascending geometric growth bars */}
              <polygon points="4,40 4,26 13,20 13,40" fill="#111111" />
              <polygon points="16,40 16,18 25,22 25,40" fill="#111111" />
              <polygon points="28,40 28,23 37,16 37,40" fill="#111111" />
              <polygon points="40,40 40,14 49,8 49,40" fill="#111111" />
              {/* Upward golden growth arrow */}
              <path
                d="M3 23L20.5 12L31 19L51.5 4.5"
                stroke="#EAB308"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polygon points="47,2 56,2 54,10.5" fill="#EAB308" />
            </svg>
            <div className="flex items-baseline tracking-[0.04em] text-[30px] sm:text-[34px] leading-none font-medium">
              <span className="text-[#111111]">BIZ</span>
              <span className="text-[#EAB308]">LEAP</span>
            </div>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-light text-[#111111] tracking-normal leading-[1.2]">
            <span className="block">Welcome to</span>
            <span className="block sm:whitespace-nowrap">
              <span className="font-normal text-[#111111]">BizLeap</span>{' '}
              <span className="font-normal text-[#CA8A04]">Workspace</span>
            </span>
          </h1>

          <p className="text-xs sm:text-sm font-light text-gray-500 max-w-md mx-auto lg:mx-0">
            Powered by <span className="text-[#111111] font-medium">BizTask ERP</span> · Teams, attendance, tasks &amp; daily operations.
          </p>
        </div>

        {/* Right Crisp White Login Card Column */}
        <div className="lg:col-span-6 w-full max-w-[420px] mx-auto lg:ml-auto lg:mr-0">
          <div className="bg-white/95 backdrop-blur-md border border-gray-200/90 rounded-2xl shadow-[0_20px_50px_rgba(17,17,17,0.07)] p-7 sm:p-9">
            <h2 className="text-xl sm:text-2xl font-medium text-[#111111] tracking-normal mb-6">
              Login
            </h2>

            <form className="space-y-5" onSubmit={handleLogin}>
              <div>
                <label htmlFor="username" className="block text-xs sm:text-sm font-medium text-gray-700 mb-1.5">
                  Username <span className="text-red-500">*</span>
                </label>
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError('');
                  }}
                  className="bizleap-input w-full px-3.5 py-2.5 rounded-lg bg-[#F9FAFB] text-gray-900 placeholder:text-gray-400 text-sm font-normal border border-gray-200 focus:bg-white focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10 transition"
                  placeholder="Enter your username"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="password" className="block text-xs sm:text-sm font-medium text-gray-700">
                    Password <span className="text-red-500">*</span>
                  </label>
                </div>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    className={`bizleap-input w-full px-3.5 py-2.5 pr-10 rounded-lg bg-[#F9FAFB] text-gray-900 placeholder:text-gray-400 text-sm font-normal border focus:bg-white focus:outline-none focus:ring-2 transition ${
                      error
                        ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20'
                        : 'border-gray-200 focus:border-[#111111] focus:ring-[#111111]/10'
                    }`}
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 transition-colors"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>

                {error && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">
                    {error}
                  </p>
                )}

                <div className="flex justify-end mt-2.5">
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(true)}
                    className="text-xs sm:text-[13px] font-medium text-gray-600 hover:text-[#111111] underline underline-offset-2 transition-colors"
                  >
                    Forgot your password?
                  </button>
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-6 rounded-lg bg-[#111111] hover:bg-[#222222] active:bg-black text-white text-sm font-medium shadow-sm transition inline-flex justify-center items-center gap-2 focus:outline-none focus:ring-2 focus:ring-[#FACC15]/70 disabled:opacity-65 disabled:cursor-not-allowed cursor-pointer"
                >
                  {loading && <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-[#FACC15]"></span>}
                  {loading ? 'Signing in...' : 'Login'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* Bottom aligned footer note */}
      <p className="relative z-10 text-center text-[11px] sm:text-xs text-gray-400 pt-6">
        BizLeap Internal Workspace · Secure team, report &amp; attendance access.
      </p>

      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white text-gray-900 border border-gray-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden p-6 relative">
            <button
              type="button"
              onClick={() => { setShowForgotModal(false); setForgotMode('request'); setForgotEmail(''); setForgotResetCode(''); setForgotNewPassword(''); setForgotMsg(''); }}
              aria-label="Close modal"
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 transition-colors"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>

            <h2 className="text-xl font-medium text-[#111111] mb-2">
              {forgotMode === 'request' ? 'Reset Password' : 'Set New Password'}
            </h2>
            <p className="text-sm text-gray-500 mb-5">
              {forgotMode === 'request'
                ? 'Enter your username or email to request password reset permission from your admin.'
                : 'Enter your username or email and new password to reset.'}
            </p>

            {forgotMsg && (
              <div className={`p-3 rounded-lg text-sm mb-4 ${
                forgotMsg.toLowerCase().includes('success') || forgotMsg.toLowerCase().includes('already have permission')
                  ? 'bg-green-50 border border-green-200 text-green-700'
                  : 'bg-red-50 border border-red-200 text-red-700'
              }`}>
                {forgotMsg}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1.5">Username or Email</label>
                <input
                  type="text"
                  value={forgotEmail}
                  onChange={e => setForgotEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 text-sm focus:bg-white focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10"
                  placeholder="Enter your username or email"
                />
              </div>

              {forgotMode === 'reset' && (
                <>
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1.5">Admin Reset Code</label>
                    <input
                      type="text"
                      value={forgotResetCode}
                      onChange={e => setForgotResetCode(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 text-sm font-mono uppercase focus:bg-white focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10"
                      placeholder="Enter reset code from your admin"
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1.5">New Password</label>
                    <div className="relative">
                      <input
                        type={showForgotNewPassword ? 'text' : 'password'}
                        value={forgotNewPassword}
                        onChange={e => setForgotNewPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-gray-50 border border-gray-200 text-gray-900 placeholder:text-gray-400 text-sm focus:bg-white focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#111111]/10"
                        placeholder="Enter new password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowForgotNewPassword(!showForgotNewPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                      >
                        {showForgotNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={handleForgotSubmit}
                disabled={forgotLoading}
                className="w-full py-2.5 bg-[#111111] hover:bg-[#222222] text-white font-medium rounded-lg transition-colors flex justify-center items-center disabled:opacity-65"
              >
                {forgotLoading ? <span className="animate-spin rounded-full h-5 w-5 border-b-2 border-[#FACC15]"></span> : (forgotMode === 'request' ? 'Request Reset' : 'Update Password')}
              </button>

              {forgotMode === 'request' && (
                <div className="text-center mt-2">
                  <button type="button" onClick={() => setForgotMode('reset')} className="text-xs text-gray-600 hover:text-[#111111] hover:underline">
                    Already got permission? Click here to set new password.
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
