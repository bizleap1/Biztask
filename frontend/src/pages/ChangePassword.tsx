import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, Eye, EyeOff, Mail, MessageCircle } from 'lucide-react';
import { authService } from '../services/authService';
import { getRoleHome, normalizeRole } from '../utils/roles';

export default function ChangePassword() {
  const initialUser = JSON.parse(sessionStorage.getItem('user') || '{}');
  const requiresContactInfo = !['SuperAdmin', 'Admin', 'OperationsManager'].includes(initialUser.role || '');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [email, setEmail] = useState<string>(initialUser.email || '');
  const [whatsappNumber, setWhatsappNumber] = useState<string>(initialUser.whatsappNumber || initialUser.phone || '');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const navigate = useNavigate();
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (newPassword !== confirmPassword) {
      setError('New passwords do not match');
      return;
    }

    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters long');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (requiresContactInfo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setError('Please enter your valid working Gmail / email address.');
      return;
    }

    const waDigits = whatsappNumber.replace(/[^\d]/g, '');
    if (requiresContactInfo && (waDigits.length < 10 || waDigits.length > 15)) {
      setError('Please enter a valid 10-15 digit working WhatsApp number.');
      return;
    }

    try {
      const data = await authService.changePassword({
        oldPassword,
        newPassword,
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(whatsappNumber.trim() ? { whatsappNumber: whatsappNumber.trim() } : {}),
      });
      
      // Update session user with fresh token, verified contact info, and cleared mustChangePassword flag
      let targetHome = '/dashboard';
      const userStr = sessionStorage.getItem('user');
      if (userStr) {
        const user = JSON.parse(userStr);
        user.mustChangePassword = false;
        if (data?.token) {
          user.token = data.token;
        }
        if (data?.role) {
          user.role = normalizeRole(data.role);
        }
        if (data?.email) {
          user.email = data.email;
        }
        if (data?.whatsappNumber) {
          user.whatsappNumber = data.whatsappNumber;
        }
        if (data?.phone) {
          user.phone = data.phone;
        }
        sessionStorage.setItem('user', JSON.stringify(user));
        targetHome = getRoleHome(user.role || '');
      }

      setSuccess('Profile & password updated! Redirecting to your portal...');
      setTimeout(() => {
        navigate(targetHome, { replace: true });
      }, 600);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to update password and profile');
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[var(--color-brand-gray-light)] flex flex-col justify-center py-8 px-4 sm:py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center">
            <ShieldAlert className="text-orange-600 w-8 h-8" />
          </div>
        </div>
        <h2 className="mt-5 text-center text-2xl sm:text-3xl font-extrabold text-[var(--color-brand-black)]">
          Complete Your Onboarding
        </h2>
        <p className="mt-2 text-center text-sm text-gray-600">
          {requiresContactInfo
            ? 'Set a new password and add your verified Gmail & working WhatsApp number so Admins and Team Leads can reach you.'
            : 'For security reasons, please update your temporary password before accessing the portal.'}
        </p>
      </div>

      <div className="mt-6 sm:mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-6 sm:py-8 px-4 shadow-pepper rounded-xl sm:px-10 border border-gray-100">
          <form className="space-y-4 sm:space-y-5" onSubmit={handleSubmit}>
            {error && (
              <div className="bg-red-50 text-red-600 p-3 rounded-md text-sm border border-red-100">
                {error}
              </div>
            )}
            {success && (
              <div className="bg-green-50 text-green-700 p-3 rounded-md text-sm border border-green-100">
                {success}
              </div>
            )}

            {requiresContactInfo && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Working Gmail Address *
                  </label>
                  <div className="mt-1 relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="yourname@gmail.com"
                      className="appearance-none block w-full pl-9 pr-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-gray-300 focus:border-gray-300 sm:text-sm"
                    />
                  </div>
                  <p className="text-[11px] text-gray-500 mt-1">Used for official reminders and drafts synced with your team.</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    Working WhatsApp Number *
                  </label>
                  <div className="mt-1 relative">
                    <MessageCircle className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-500" size={16} />
                    <input
                      type="tel"
                      required
                      value={whatsappNumber}
                      onChange={(e) => setWhatsappNumber(e.target.value)}
                      placeholder="e.g. 9876543210 or 919876543210"
                      className="appearance-none block w-full pl-9 pr-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-gray-300 focus:border-gray-300 sm:text-sm font-mono"
                    />
                  </div>
                  <p className="text-[11px] text-gray-500 mt-1">10-digit Indian numbers automatically prefix 91 for WhatsApp drafts.</p>
                </div>
              </>
            )}
            
            <div>
              <label className="block text-sm font-medium text-gray-700">
                Current Temporary Password *
              </label>
              <div className="mt-1 relative">
                <input
                  type={showOld ? 'text' : 'password'}
                  required
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  className="appearance-none block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-gray-300 focus:border-gray-300 sm:text-sm pr-10"
                />
                <button 
                  type="button" 
                  onClick={() => setShowOld(!showOld)} 
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600"
                >
                  {showOld ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700">
                New Password *
              </label>
              <div className="mt-1 relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="appearance-none block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-gray-300 focus:border-gray-300 sm:text-sm pr-10"
                />
                <button 
                  type="button" 
                  onClick={() => setShowNew(!showNew)} 
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600"
                >
                  {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700">
                Confirm New Password *
              </label>
              <div className="mt-1 relative">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="appearance-none block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-gray-300 focus:border-gray-300 sm:text-sm pr-10"
                />
                <button 
                  type="button" 
                  onClick={() => setShowConfirm(!showConfirm)} 
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600"
                >
                  {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-300 transition-colors"
              >
                Save Contact Info &amp; Update Password
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
